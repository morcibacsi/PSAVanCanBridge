"""Check the local LP artifact against the firmware ELF and flash image.

Run with PlatformIO's Python (which supplies pyelftools), after pio run.
This does not verify the image currently flashed on hardware.
"""
from pathlib import Path
import hashlib
import sys
from elftools.elf.elffile import ELFFile

root = Path(__file__).resolve().parents[2]
build = root / '.pio' / 'build' / (sys.argv[1] if len(sys.argv) > 1 else 'esp32c6_v16')
lp_dir = build / 'esp-idf' / 'src' / 'ulp_main'
lp_bytes = (lp_dir / 'ulp_main.bin').read_bytes()

with (build / 'firmware.elf').open('rb') as stream, (lp_dir / 'ulp_main.elf').open('rb') as lp_stream:
    firmware, lp = ELFFile(stream), ELFFile(lp_stream)
    symbols = firmware.get_section_by_name('.symtab')
    lp_symbols = lp.get_section_by_name('.symtab')
    start = symbols.get_symbol_by_name('_binary_ulp_main_bin_start')[0]
    end = symbols.get_symbol_by_name('_binary_ulp_main_bin_end')[0]
    section = firmware.get_section(start['st_shndx'])
    offset = start['st_value'] - section['sh_addr']
    size = end['st_value'] - start['st_value']
    assert size == len(lp_bytes), (size, len(lp_bytes))
    assert section.data()[offset:offset + size] == lp_bytes, 'Firmware embeds different LP bytes'
    checked = 0
    # GNU ld PROVIDE omits unused exports; check every symbol HP actually uses.
    for symbol in symbols.iter_symbols():
        if symbol.name.startswith('ulp_VAN_') or symbol.name.startswith('ulp_SET_VAN_'):
            original = lp_symbols.get_symbol_by_name(symbol.name[4:])
            assert original and original[0]['st_value'] == symbol['st_value'], symbol.name
            checked += 1
    assert checked > 0

image = (build / 'firmware.bin').read_bytes()
assert image.find(lp_bytes) >= 0, 'LP bytes missing from flash image'
print(f'PASS: {len(lp_bytes)} LP bytes identical in LP binary, firmware ELF and firmware.bin')
print(f'PASS: {checked} shared symbol addresses match LP and HP ELF')
print('LP SHA256:', hashlib.sha256(lp_bytes).hexdigest())
print('Firmware SHA256:', hashlib.sha256(image).hexdigest())
