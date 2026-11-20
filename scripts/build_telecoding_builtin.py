"""Builds the built-in Telecoding definitions of the NAC web app.

Reads ECU definition JSON files (PyPSADiag format) from BASE_DIR, keeps only the
zones and fields listed in DEFINITIONS, and writes them minified to OUTPUT_PATH.
The app bundle imports that file; prebuild_script.py compresses the bundle, so
the output is only trimmed and minified here, not compressed.

Run it by hand (build_telecoding_builtin.bat), then build_webapp.bat.
    python scripts/build_telecoding_builtin.py [base_dir]
"""

import json
import os
import re
import sys

BASE_DIR = r"C:\GIT\Python\PyPSADiag\json"

OUTPUT_PATH = os.path.join(os.path.dirname(__file__), "..", "webapp", "app", "src", "telecoding", "builtinDefinitions.json")

# Each definition:
#   "source":   JSON file relative to BASE_DIR.
#   "label":    name shown in the Telecoding built-in list (optional, default: the file's "name").
#   "select":   default field property used to pick fields by value (optional, default "name").
#               Definitions use "name", "extra_name", "name_original" or "id".
#   "zones":    zone ID -> "*" for the whole zone, or {"select": <property, optional>, "fields": [<values>]}.
#               Every listed value must match exactly one field of the zone.
DEFINITIONS = [
    {
        "source": "TELEMAT/NAC.json",
        "label": "NAC",
        "select": "extra_name",
        "zones": {
            "2100": {"fields": ["AAS"]},
            "2104": {"fields": ["ATT_DG_HIFI", "TYPE_EXPORT_MEDIA", "TYPE_EXP_MEDIA_CAN"]},
            "2108": {"fields": ["T_EXT", "DAT_DG_BRAND_CFG", "SMARTAPPS", "ATT_DG_USB", "ATT_DG_USB_2ND", "DIAG_ML_ON_OFF"]},
            "2125": {"fields": ["OBC"]},
            "2114": {"fields": ["ATT_DG_INTERNET", "VERR_INTERNET", "ATT_DG_CONF_INTERNET_001"]},
            "2117": {"fields": ["NB_ANTENNE", "ANTENNE_1", "ANTENNE_2"]},
            "2110": "*",
            "2118": "*",
            "2131": "*",
            "211C": "*",
            "F190": "*",
        },
    },
    {
        "source": "AUTORADIO/RD45.json",
        "label": "RD45",
        "select": "id",
        "zones": {
            "B0": "*",
            "B1": {"fields": [
                "CFG_D7B_RADIO_AUD_CONF_HP_000",
                "CFG_AIQ_RADIO_TYPE_ANTENNE_1_000",
                "CFG_BPQ_RADIO_DAB_ACTIF_000",
                "CFG_AH2_RADIO_NB_ANTENNE_000",
                "CFG_AIR_RADIO_TYPE_ANTENNE_2_000"]
            }
        }
    },
    {
        "source": "MATT/MATT2010.json",
        "label": "MATT2010",
        "select": "id",
        "zones": {
            "2100": {
                "fields":
                [
                    "CFG_BQC_MATT_CONF_HARMONIE_000",
                    "CFG_BQD_MATT_CONF_SILHOUETTE_000",
                    "CFG_D2V_MATT_PRES_AAS_000",
                    "CFG_DC1_MATT_CONF_VIT_CONSEILLE_000",
                    "CFG_D8H_MATT_MARQUE_000"
                ]
            },
            "0200": {
                "fields":
                [
                    "CONF_MODE_AFF_RAP",
                    "CONF_TACHY",
                    "CONF_AFF_CHIFFRE_RAP",
                    "CONF_EMPL_INF_ODO",
                    "CONF_EMPL_INF_LRVV",
                    "CONF_EMPL_INF_INST",
                ]
            }
        }
    },

]

# Properties the app's parser (webapp/app/src/telecoding/model.js) reads; everything else is dropped.
ZONE_KEYS = ("name", "tab")
FIELD_KEYS = ("name", "byte", "mask", "form_type", "type", "byte_range", "zoneLength", "params", "params_ref",
              "signed", "scale", "offset", "decimals", "min", "max", "padding_byte", "available_logic")
OPTION_KEYS = ("name", "mask", "value")
ROOT_KEYS = ("tx_id", "rx_id", "protocol", "keys")


class ConfigError(Exception):
    pass


def is_object(value):
    return isinstance(value, dict)


def zone_fields(zone):
    """Top-level fields of a zone, the same way the app reads them."""
    if zone.get("form_type") and zone.get("form_type") != "multi":
        return [zone]
    if isinstance(zone.get("params"), list):
        return zone["params"]
    return [value for value in zone.values() if is_object(value) and value.get("form_type")]


def flatten(items):
    """Controls of a zone with nested multi groups flattened (the app flattens them too)."""
    result = []
    for item in items:
        if not is_object(item):
            continue
        if item.get("form_type") == "multi":
            result.extend(flatten(item.get("params") or []))
        elif item.get("form_type"):
            result.append(item)
    return result


def trim_field(field, enums, used_enums):
    result = {key: field[key] for key in FIELD_KEYS if key in field}
    if isinstance(result.get("params"), list):
        result["params"] = [{key: option[key] for key in OPTION_KEYS if key in option}
                            for option in result["params"] if is_object(option)]
    ref = result.get("params_ref")
    if ref is not None:
        if ref not in enums:
            raise ConfigError("params_ref '%s' is not defined in enums" % ref)
        used_enums.add(ref)
    return result


def select_fields(zone_id, controls, rule, default_select):
    if rule == "*":
        return controls
    if not is_object(rule) or not isinstance(rule.get("fields"), list) or not rule["fields"]:
        raise ConfigError("zone %s: use \"*\" or {\"fields\": [...]}" % zone_id)
    prop = rule.get("select", default_select)
    chosen = []
    for value in rule["fields"]:
        matches = [field for field in controls if field.get(prop) == value]
        if len(matches) != 1:
            known = ", ".join(str(field.get(prop)) for field in controls if prop in field) or "none"
            raise ConfigError("zone %s: %s = %r matches %d fields (known: %s)" % (zone_id, prop, value, len(matches), known))
        if matches[0] not in chosen:
            chosen.append(matches[0])
    # Keep the source order, so fields appear as in the original definition.
    return [field for field in controls if field in chosen]


def build_definition(base_dir, config):
    path = os.path.join(base_dir, config["source"])
    with open(path, encoding="utf-8-sig") as handle:
        source = json.load(handle)
    zones = source.get("zones")
    if not is_object(zones):
        raise ConfigError("%s has no zones object" % config["source"])
    lookup = {zone_id.upper(): zone_id for zone_id in zones}
    enums = source.get("enums") if is_object(source.get("enums")) else {}
    default_select = config.get("select", "name")
    used_enums = set()
    used_tabs = set()
    result_zones = {}
    report = []
    for zone_id, rule in config["zones"].items():
        key = lookup.get(zone_id.upper())
        if key is None:
            raise ConfigError("%s: zone %s not found" % (config["source"], zone_id))
        zone = zones[key]
        if not is_object(zone):
            raise ConfigError("zone %s is not an object" % zone_id)
        controls = flatten(zone_fields(zone))
        if not controls:
            raise ConfigError("zone %s has no fields" % zone_id)
        chosen = select_fields(zone_id, controls, rule, default_select)
        trimmed = [trim_field(field, enums, used_enums) for field in chosen]
        single = zone.get("form_type") and zone.get("form_type") != "multi" and rule == "*"
        if single:
            # Single-field zone (for example F190): the zone itself is the field.
            out = trimmed[0]
            if "tab" in zone:
                out["tab"] = zone["tab"]
        else:
            out = {key_name: zone[key_name] for key_name in ZONE_KEYS if key_name in zone}
            out["form_type"] = "multi"
            out["params"] = trimmed
        if "tab" in zone:
            used_tabs.add(zone["tab"])
        result_zones[key] = out
        names = [str(field.get("name", "?")) for field in chosen]
        report.append("  %s: %d of %d fields (%s)" % (key, len(chosen), len(controls), "; ".join(names)))

    result = {"name": config.get("label") or source.get("name")}
    result.update({key: source[key] for key in ROOT_KEYS if key in source})
    tabs = source.get("tabs")
    if is_object(tabs):
        kept = {tab: tabs[tab] for tab in tabs if tab in used_tabs}
        if kept:
            result["tabs"] = kept
    if used_enums:
        result["enums"] = {name: enums[name] for name in sorted(used_enums)}
    result["zones"] = result_zones
    check_definition(result)
    return result, report


def check_definition(definition):
    """Basic checks matching the app's parser; the app validates the file again when it is opened."""
    if not isinstance(definition.get("name"), str) or not definition["name"]:
        raise ConfigError("definition needs a name (set \"label\")")
    if definition.get("protocol") not in ("uds", "kwp_hab"):
        raise ConfigError("unsupported protocol %r" % definition.get("protocol"))
    for key in ("tx_id", "rx_id"):
        if not isinstance(definition.get(key), str) or not re.match(r"^(?:0x)?[0-9a-fA-F]{1,8}$", definition[key]):
            raise ConfigError("%s must be a hexadecimal string" % key)
    pattern = r"^[0-9a-fA-F]{4}$" if definition["protocol"] == "uds" else r"^[0-9a-fA-F]{2}$"
    for zone_id in definition["zones"]:
        if not re.match(pattern, zone_id):
            raise ConfigError("zone ID %s does not match the protocol" % zone_id)


def main():
    base_dir = sys.argv[1] if len(sys.argv) > 1 else BASE_DIR
    if not os.path.isdir(base_dir):
        print("Definition directory not found: %s" % base_dir)
        return 1
    entries = []
    try:
        for config in DEFINITIONS:
            definition, report = build_definition(base_dir, config)
            entries.append(definition)
            print("%s (%s)" % (definition["name"], config["source"]))
            print("\n".join(report))
    except (ConfigError, OSError, ValueError) as error:
        print("Error: %s" % error)
        return 1
    labels = [entry["name"] for entry in entries]
    if len(set(labels)) != len(labels):
        print("Error: built-in definitions need unique names (set \"label\")")
        return 1
    text = json.dumps(entries, ensure_ascii=False, separators=(",", ":"))
    output = os.path.normpath(OUTPUT_PATH)
    with open(output, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text + "\n")
    print("Wrote %s (%d bytes, %d definitions)" % (output, len(text.encode("utf-8")), len(entries)))
    print("Run build_webapp.bat to rebuild the app and data/app.js.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
