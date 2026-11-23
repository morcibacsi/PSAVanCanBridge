// Generated from nac-uart-manager/can_table/aee2010.json by can_table/copy_to_webapp.py;
// change it there. The AEE2010 CAN table: see that folder's README.md.
export default {
    "format": 1,
    "protocol": "AEE2010",
    "about": "The AEE2010 comfort CAN frames the NAC sees, both directions (parse: frame -> car state, generate: car state -> frame). See can_table/README.md.",
    "transforms": {
        "fanSpeed": "parse: 0 = no value (skip), else v - 1. generate: 0x0F (unknown) -> 1, else v + 1",
        "doorsPopup": "generate, message level: the doors pop-up of MessageHandler_1A1_2010 (keeps the previous door status)"
    },
    "members": {
        "AirConditionerStatus.Direction": {
            "field": "AirConditionerStatus",
            "bit": 24,
            "width": 8
        },
        "AirConditionerStatus.FanSpeed": {
            "field": "AirConditionerStatus",
            "bit": 8,
            "width": 8
        },
        "AirConditionerStatus.IsHeatingPanelOn": {
            "field": "AirConditionerStatus",
            "bit": 0,
            "width": 1
        },
        "CarIndicatorLights.abs_fault": {
            "field": "CarIndicatorLights",
            "bit": 29,
            "width": 1
        },
        "CarIndicatorLights.antipollution_fault": {
            "field": "CarIndicatorLights",
            "bit": 13,
            "width": 1
        },
        "CarIndicatorLights.authorize_vth": {
            "field": "CarIndicatorLights",
            "bit": 47,
            "width": 1
        },
        "CarIndicatorLights.auto_wiping_active": {
            "field": "CarIndicatorLights",
            "bit": 11,
            "width": 1
        },
        "CarIndicatorLights.battery_charge_fault": {
            "field": "CarIndicatorLights",
            "bit": 17,
            "width": 1
        },
        "CarIndicatorLights.brake_pad_fault": {
            "field": "CarIndicatorLights",
            "bit": 26,
            "width": 1
        },
        "CarIndicatorLights.break_fluid_alert": {
            "field": "CarIndicatorLights",
            "bit": 2,
            "width": 1
        },
        "CarIndicatorLights.caar_lamp_status": {
            "field": "CarIndicatorLights",
            "bit": 35,
            "width": 2
        },
        "CarIndicatorLights.coolant_level_alert": {
            "field": "CarIndicatorLights",
            "bit": 5,
            "width": 1
        },
        "CarIndicatorLights.coolant_temp_max": {
            "field": "CarIndicatorLights",
            "bit": 7,
            "width": 1
        },
        "CarIndicatorLights.curve_code_fault": {
            "field": "CarIndicatorLights",
            "bit": 38,
            "width": 1
        },
        "CarIndicatorLights.dsg_fault": {
            "field": "CarIndicatorLights",
            "bit": 0,
            "width": 1
        },
        "CarIndicatorLights.engine_cold": {
            "field": "CarIndicatorLights",
            "bit": 1,
            "width": 1
        },
        "CarIndicatorLights.esp_fault": {
            "field": "CarIndicatorLights",
            "bit": 28,
            "width": 1
        },
        "CarIndicatorLights.fap_clogged": {
            "field": "CarIndicatorLights",
            "bit": 12,
            "width": 1
        },
        "CarIndicatorLights.fse_system_fault": {
            "field": "CarIndicatorLights",
            "bit": 31,
            "width": 1
        },
        "CarIndicatorLights.fse_tightening_fault": {
            "field": "CarIndicatorLights",
            "bit": 30,
            "width": 1
        },
        "CarIndicatorLights.gearbox_fault": {
            "field": "CarIndicatorLights",
            "bit": 27,
            "width": 1
        },
        "CarIndicatorLights.gearbox_position": {
            "field": "CarIndicatorLights",
            "bit": 41,
            "width": 4
        },
        "CarIndicatorLights.generator_fault": {
            "field": "CarIndicatorLights",
            "bit": 16,
            "width": 1
        },
        "CarIndicatorLights.max_rpm_1": {
            "field": "CarIndicatorLights",
            "bit": 10,
            "width": 1
        },
        "CarIndicatorLights.max_rpm_2": {
            "field": "CarIndicatorLights",
            "bit": 9,
            "width": 1
        },
        "CarIndicatorLights.mil": {
            "field": "CarIndicatorLights",
            "bit": 25,
            "width": 1
        },
        "CarIndicatorLights.number_of_gears": {
            "field": "CarIndicatorLights",
            "bit": 6,
            "width": 1
        },
        "CarIndicatorLights.oil_level_alert": {
            "field": "CarIndicatorLights",
            "bit": 4,
            "width": 1
        },
        "CarIndicatorLights.oil_pressure_alert": {
            "field": "CarIndicatorLights",
            "bit": 3,
            "width": 1
        },
        "CarIndicatorLights.power_steering_fault": {
            "field": "CarIndicatorLights",
            "bit": 34,
            "width": 1
        },
        "CarIndicatorLights.serious_ref_ehb_fault": {
            "field": "CarIndicatorLights",
            "bit": 19,
            "width": 1
        },
        "CarIndicatorLights.serious_suspension_fault": {
            "field": "CarIndicatorLights",
            "bit": 18,
            "width": 1
        },
        "CarIndicatorLights.stt_lamp_status": {
            "field": "CarIndicatorLights",
            "bit": 32,
            "width": 2
        },
        "CarIndicatorLights.tyre_pressure_low": {
            "field": "CarIndicatorLights",
            "bit": 15,
            "width": 1
        },
        "CarIndicatorLights.tyre_punctured": {
            "field": "CarIndicatorLights",
            "bit": 14,
            "width": 1
        },
        "CarIndicatorLights.water_in_diesel": {
            "field": "CarIndicatorLights",
            "bit": 39,
            "width": 1
        },
        "CarSignalLights.activate_front_passenger_protection": {
            "field": "CarSignalLights",
            "bit": 32,
            "width": 1
        },
        "CarSignalLights.change_color": {
            "field": "CarSignalLights",
            "bit": 41,
            "width": 1
        },
        "CarSignalLights.change_personalization": {
            "field": "CarSignalLights",
            "bit": 40,
            "width": 1
        },
        "CarSignalLights.child_security_active": {
            "field": "CarSignalLights",
            "bit": 13,
            "width": 1
        },
        "CarSignalLights.cmb_active": {
            "field": "CarSignalLights",
            "bit": 34,
            "width": 1
        },
        "CarSignalLights.diesel_pre_heating": {
            "field": "CarSignalLights",
            "bit": 23,
            "width": 1
        },
        "CarSignalLights.driver_seatbelt_warning": {
            "field": "CarSignalLights",
            "bit": 30,
            "width": 1
        },
        "CarSignalLights.driver_seatbelt_warning_blinking": {
            "field": "CarSignalLights",
            "bit": 29,
            "width": 1
        },
        "CarSignalLights.drl": {
            "field": "CarSignalLights",
            "bit": 0,
            "width": 1
        },
        "CarSignalLights.esp_in_progress": {
            "field": "CarSignalLights",
            "bit": 17,
            "width": 1
        },
        "CarSignalLights.esp_inactivated": {
            "field": "CarSignalLights",
            "bit": 18,
            "width": 1
        },
        "CarSignalLights.foot_on_break_indicator": {
            "field": "CarSignalLights",
            "bit": 10,
            "width": 2
        },
        "CarSignalLights.foot_on_clutch": {
            "field": "CarSignalLights",
            "bit": 44,
            "width": 2
        },
        "CarSignalLights.front_foglight": {
            "field": "CarSignalLights",
            "bit": 4,
            "width": 1
        },
        "CarSignalLights.fse_inhibited": {
            "field": "CarSignalLights",
            "bit": 8,
            "width": 1
        },
        "CarSignalLights.fuel_level_low": {
            "field": "CarSignalLights",
            "bit": 31,
            "width": 1
        },
        "CarSignalLights.handbrake_signal": {
            "field": "CarSignalLights",
            "bit": 9,
            "width": 1
        },
        "CarSignalLights.high_beam_on": {
            "field": "CarSignalLights",
            "bit": 5,
            "width": 1
        },
        "CarSignalLights.left_turn_indicator": {
            "field": "CarSignalLights",
            "bit": 1,
            "width": 1
        },
        "CarSignalLights.low_beam_on": {
            "field": "CarSignalLights",
            "bit": 6,
            "width": 1
        },
        "CarSignalLights.minc_blinking": {
            "field": "CarSignalLights",
            "bit": 43,
            "width": 1
        },
        "CarSignalLights.operation_indicator_light_blinking": {
            "field": "CarSignalLights",
            "bit": 20,
            "width": 1
        },
        "CarSignalLights.operation_indicator_light_on": {
            "field": "CarSignalLights",
            "bit": 21,
            "width": 1
        },
        "CarSignalLights.parking_light_indicator": {
            "field": "CarSignalLights",
            "bit": 7,
            "width": 1
        },
        "CarSignalLights.passenger_airbag_activated": {
            "field": "CarSignalLights",
            "bit": 12,
            "width": 1
        },
        "CarSignalLights.passenger_seatbelt_warning": {
            "field": "CarSignalLights",
            "bit": 28,
            "width": 1
        },
        "CarSignalLights.passenger_seatbelt_warning_blinking": {
            "field": "CarSignalLights",
            "bit": 27,
            "width": 1
        },
        "CarSignalLights.ready_lamp": {
            "field": "CarSignalLights",
            "bit": 42,
            "width": 1
        },
        "CarSignalLights.rear_foglight": {
            "field": "CarSignalLights",
            "bit": 3,
            "width": 1
        },
        "CarSignalLights.right_turn_indicator": {
            "field": "CarSignalLights",
            "bit": 2,
            "width": 1
        },
        "CarSignalLights.row1_rc_seatbelt_forgotten": {
            "field": "CarSignalLights",
            "bit": 38,
            "width": 1
        },
        "CarSignalLights.row1_rc_seatbelt_forgotten_blinking": {
            "field": "CarSignalLights",
            "bit": 37,
            "width": 1
        },
        "CarSignalLights.row1_rl_seatbelt_forgotten": {
            "field": "CarSignalLights",
            "bit": 24,
            "width": 1
        },
        "CarSignalLights.row1_rl_seatbelt_forgotten_blinking": {
            "field": "CarSignalLights",
            "bit": 39,
            "width": 1
        },
        "CarSignalLights.row1_rr_seatbelt_forgotten": {
            "field": "CarSignalLights",
            "bit": 36,
            "width": 1
        },
        "CarSignalLights.row1_rr_seatbelt_forgotten_blinking": {
            "field": "CarSignalLights",
            "bit": 35,
            "width": 1
        },
        "CarSignalLights.scr_indicator": {
            "field": "CarSignalLights",
            "bit": 25,
            "width": 2
        },
        "CarSignalLights.service_indicator_exclamation": {
            "field": "CarSignalLights",
            "bit": 15,
            "width": 1
        },
        "CarSignalLights.stop_light": {
            "field": "CarSignalLights",
            "bit": 14,
            "width": 1
        },
        "CarSignalLights.suspension_status": {
            "field": "CarSignalLights",
            "bit": 16,
            "width": 1
        },
        "CarSignalLights.warning_light_active": {
            "field": "CarSignalLights",
            "bit": 33,
            "width": 1
        },
        "DisplayMessage.Field1": {
            "field": "DisplayMessage",
            "bit": 0,
            "width": 8
        },
        "DisplayMessage.Field2": {
            "field": "DisplayMessage",
            "bit": 8,
            "width": 8
        },
        "DisplayMessage.Field3": {
            "field": "DisplayMessage",
            "bit": 16,
            "width": 8
        },
        "DisplayMessage.Field4": {
            "field": "DisplayMessage",
            "bit": 24,
            "width": 8
        },
        "DisplayMessage.Field5": {
            "field": "DisplayMessage",
            "bit": 32,
            "width": 8
        },
        "DisplayMessage.Field6": {
            "field": "DisplayMessage",
            "bit": 40,
            "width": 8
        },
        "DisplayMessage.Field7": {
            "field": "DisplayMessage",
            "bit": 48,
            "width": 8
        },
        "DisplayMessage.Field8": {
            "field": "DisplayMessage",
            "bit": 56,
            "width": 8
        },
        "DoorStatus.front_left_door_open": {
            "field": "DoorStatus",
            "bit": 7,
            "width": 1
        },
        "DoorStatus.front_right_door_open": {
            "field": "DoorStatus",
            "bit": 6,
            "width": 1
        },
        "DoorStatus.fuel_flap_open": {
            "field": "DoorStatus",
            "bit": 0,
            "width": 1
        },
        "DoorStatus.hood_open": {
            "field": "DoorStatus",
            "bit": 2,
            "width": 1
        },
        "DoorStatus.rear_left_door_open": {
            "field": "DoorStatus",
            "bit": 5,
            "width": 1
        },
        "DoorStatus.rear_window_open": {
            "field": "DoorStatus",
            "bit": 1,
            "width": 1
        },
        "DoorStatus.rear_right_door_open": {
            "field": "DoorStatus",
            "bit": 4,
            "width": 1
        },
        "DoorStatus.trunk_open": {
            "field": "DoorStatus",
            "bit": 3,
            "width": 1
        },
        "ParkingAidStatus.BeepDelay": {
            "field": "ParkingAidStatus",
            "bit": 40,
            "width": 8
        },
        "ParkingAidStatus.BeepDuration": {
            "field": "ParkingAidStatus",
            "bit": 32,
            "width": 2
        },
        "ParkingAidStatus.BeepLocation": {
            "field": "ParkingAidStatus",
            "bit": 34,
            "width": 1
        },
        "ParkingAidStatus.Channel": {
            "field": "ParkingAidStatus",
            "bit": 8,
            "width": 2
        },
        "ParkingAidStatus.FrontDistance": {
            "field": "ParkingAidStatus",
            "bit": 19,
            "width": 3
        },
        "ParkingAidStatus.FrontLeftDistance": {
            "field": "ParkingAidStatus",
            "bit": 24,
            "width": 3
        },
        "ParkingAidStatus.FrontRightDistance": {
            "field": "ParkingAidStatus",
            "bit": 27,
            "width": 3
        },
        "ParkingAidStatus.FrontStatus": {
            "field": "ParkingAidStatus",
            "bit": 3,
            "width": 3
        },
        "ParkingAidStatus.MeasuredFreeSpace": {
            "field": "ParkingAidStatus",
            "bit": 54,
            "width": 2
        },
        "ParkingAidStatus.MeasurementSide": {
            "field": "ParkingAidStatus",
            "bit": 50,
            "width": 2
        },
        "ParkingAidStatus.MeasurementStatus": {
            "field": "ParkingAidStatus",
            "bit": 56,
            "width": 3
        },
        "ParkingAidStatus.RearDistance": {
            "field": "ParkingAidStatus",
            "bit": 10,
            "width": 3
        },
        "ParkingAidStatus.RearLeftDistance": {
            "field": "ParkingAidStatus",
            "bit": 13,
            "width": 3
        },
        "ParkingAidStatus.RearRightDistance": {
            "field": "ParkingAidStatus",
            "bit": 16,
            "width": 3
        },
        "ParkingAidStatus.RearStatus": {
            "field": "ParkingAidStatus",
            "bit": 0,
            "width": 3
        },
        "ParkingAidStatus.Show": {
            "field": "ParkingAidStatus",
            "bit": 49,
            "width": 1
        },
        "ParkingAidStatus.ShowMeasuredSpaceOnDisplay": {
            "field": "ParkingAidStatus",
            "bit": 53,
            "width": 1
        },
        "ParkingAidStatus.SoundEnabled": {
            "field": "ParkingAidStatus",
            "bit": 6,
            "width": 1
        },
        "ParkingAidStatus.WhichSideWasMeasured": {
            "field": "ParkingAidStatus",
            "bit": 52,
            "width": 1
        }
    },
    "messages": {
        "0x036": {
            "length": 8,
            "minLength": 7,
            "checked": "parse",
            "fields": [
                {
                    "state": "IsReverseEngaged",
                    "byte": 0,
                    "bits": "6-7",
                    "parse": {
                        "map": {
                            "2": 1,
                            "default": 0
                        }
                    },
                    "note": "driving direction 2 = reverse"
                },
                {
                    "state": "EconomyMode",
                    "byte": 2,
                    "bits": "7"
                },
                {
                    "state": "DashboardBrightness",
                    "byte": 3,
                    "bits": "0-3"
                },
                {
                    "state": "BlackPanelStatus",
                    "byte": 3,
                    "bits": "4"
                },
                {
                    "state": "NightMode",
                    "byte": 3,
                    "bits": "5"
                },
                {
                    "state": "IgnitionMode",
                    "byte": 4,
                    "bits": "0-2"
                },
                {
                    "state": "IsReverseCameraOn",
                    "byte": 6,
                    "bits": "3"
                }
            ]
        },
        "0x0B6": {
            "length": 8,
            "checked": "both",
            "minLength": 7,
            "periodMs": 100,
            "offsetMs": 20,
            "fields": [
                {
                    "state": "Rpm",
                    "bytes": "0-1"
                },
                {
                    "state": "Speed",
                    "bytes": "2-3"
                },
                {
                    "state": "DistanceForCMB",
                    "bytes": "4-5"
                },
                {
                    "state": "ConsumptionForCMB",
                    "byte": 6
                },
                {
                    "byte": 7,
                    "parse": false,
                    "generate": {
                        "const": "0xD0"
                    }
                }
            ]
        },
        "0x0E1": {
            "length": 8,
            "minLength": 7,
            "checked": "parse",
            "fields": [
                {
                    "state": "ParkingAidStatus.MeasurementSide",
                    "byte": 0,
                    "bits": "0-1"
                },
                {
                    "state": "ParkingAidStatus.FrontStatus",
                    "byte": 0,
                    "bits": "2-4"
                },
                {
                    "state": "ParkingAidStatus.RearStatus",
                    "byte": 0,
                    "bits": "5-7"
                },
                {
                    "state": "ParkingAidStatus.SoundEnabled",
                    "byte": 1,
                    "bits": "4"
                },
                {
                    "state": "ParkingAidStatus.BeepLocation",
                    "byte": 1,
                    "bits": "5"
                },
                {
                    "state": "ParkingAidStatus.Channel",
                    "byte": 1,
                    "bits": "6-7"
                },
                {
                    "state": "ParkingAidStatus.BeepDelay",
                    "byte": 2,
                    "bits": "0-5"
                },
                {
                    "state": "ParkingAidStatus.BeepDuration",
                    "byte": 2,
                    "bits": "6-7"
                },
                {
                    "state": "ParkingAidStatus.RearDistance",
                    "byte": 3,
                    "bits": "2-4"
                },
                {
                    "state": "ParkingAidStatus.RearLeftDistance",
                    "byte": 3,
                    "bits": "5-7"
                },
                {
                    "state": "ParkingAidStatus.FrontLeftDistance",
                    "byte": 4,
                    "bits": "2-4"
                },
                {
                    "state": "ParkingAidStatus.RearRightDistance",
                    "byte": 4,
                    "bits": "5-7"
                },
                {
                    "state": "ParkingAidStatus.Show",
                    "byte": 5,
                    "bits": "1"
                },
                {
                    "state": "ParkingAidStatus.FrontRightDistance",
                    "byte": 5,
                    "bits": "2-4"
                },
                {
                    "state": "ParkingAidStatus.FrontDistance",
                    "byte": 5,
                    "bits": "5-7"
                },
                {
                    "state": "ParkingAidStatus.WhichSideWasMeasured",
                    "byte": 6,
                    "bits": "1"
                },
                {
                    "state": "ParkingAidStatus.ShowMeasuredSpaceOnDisplay",
                    "byte": 6,
                    "bits": "2"
                },
                {
                    "state": "ParkingAidStatus.MeasuredFreeSpace",
                    "byte": 6,
                    "bits": "3-4"
                },
                {
                    "state": "ParkingAidStatus.MeasurementStatus",
                    "byte": 6,
                    "bits": "5-7"
                }
            ]
        },
        "0x0E6": {
            "length": 8,
            "minLength": 5,
            "staleMs": 5000,
            "checked": "parse",
            "fields": [
                {
                    "state": "ABRFault",
                    "byte": 0,
                    "bits": "0"
                },
                {
                    "state": "BrakeFluidLevelAlert",
                    "byte": 0,
                    "bits": "1"
                },
                {
                    "state": "BrakePadsWorn",
                    "byte": 0,
                    "bits": "2"
                },
                {
                    "state": "ABSInProgess",
                    "byte": 0,
                    "bits": "5"
                },
                {
                    "state": "RearLeftWheelCounter",
                    "bytes": "1-2"
                },
                {
                    "state": "RearRightWheelCounter",
                    "bytes": "3-4"
                }
            ]
        },
        "0x0F6": {
            "length": 8,
            "checked": "both",
            "periodMs": 400,
            "offsetMs": 240,
            "staleMs": 5000,
            "note": "byte 0 as PSA's MESSAGERIE_HABITACLE_AEE2010 3.44 p. 517 (CONF_DONNEES_BSI_LENTES); the bridge's key_position is 1 bit wide, see README.md",
            "fields": [
                {
                    "state": "EngineStatus",
                    "byte": 0,
                    "bits": "0-1"
                },
                {
                    "state": "EngineRunning",
                    "byte": 0,
                    "bits": "2",
                    "note": "ETAT_GEN, generator operational"
                },
                {
                    "state": "KeyPosition",
                    "byte": 0,
                    "bits": "3-4",
                    "generate": {
                        "select": "USE_IGNITION_SIGNAL_FROM_SOURCE_BUS",
                        "true": {
                            "state": "KeyPosition"
                        },
                        "false": {
                            "const": 1
                        }
                    }
                },
                {
                    "state": "Ignition",
                    "byte": 0,
                    "bits": "3-4",
                    "parse": {
                        "map": {
                            "0": 0,
                            "default": 1
                        }
                    },
                    "generate": false
                },
                {
                    "state": "FactoryMode",
                    "byte": 0,
                    "bits": "5"
                },
                {
                    "byte": 0,
                    "bits": "6-7",
                    "parse": false,
                    "generate": {
                        "state": "FactoryMode",
                        "map": {
                            "1": 0,
                            "default": 2
                        }
                    }
                },
                {
                    "state": "CoolantTemperature",
                    "byte": 1
                },
                {
                    "state": "Odometer",
                    "bytes": "2-4"
                },
                {
                    "state": "ExternalTemperature",
                    "byte": 5
                },
                {
                    "byte": 6,
                    "parse": false,
                    "generate": {
                        "state": "ExternalTemperature"
                    },
                    "note": "the filtered outside temperature; the bridge sends the same value"
                },
                {
                    "state": "CarSignalLights.left_turn_indicator",
                    "byte": 7,
                    "bits": "0"
                },
                {
                    "state": "CarSignalLights.right_turn_indicator",
                    "byte": 7,
                    "bits": "1"
                },
                {
                    "state": "WiperStatus",
                    "byte": 7,
                    "bits": "6"
                },
                {
                    "state": "IsReverseEngaged",
                    "byte": 7,
                    "bits": "7"
                }
            ]
        },
        "0x10B": {
            "length": 8,
            "minLength": 4,
            "checked": "parse",
            "fields": [
                {
                    "state": "SteeringAngle",
                    "bytes": "0-1"
                },
                {
                    "state": "SteeringSpeed",
                    "byte": 2
                },
                {
                    "state": "SteeringStatus",
                    "byte": 3
                }
            ]
        },
        "0x120": {
            "length": 8,
            "checked": "both",
            "periodMs": 1000,
            "offsetMs": 390,
            "staleMs": 5000,
            "mux": {
                "byte": 0,
                "bits": "6-7",
                "cycle": [
                    1,
                    2,
                    3
                ],
                "fields": [
                    {
                        "byte": 0,
                        "bits": "2-3",
                        "parse": false,
                        "generate": {
                            "const": 3
                        }
                    },
                    {
                        "byte": 0,
                        "bits": "4-5",
                        "parse": false,
                        "generate": {
                            "const": 3
                        }
                    }
                ],
                "cases": {
                    "1": [
                        {
                            "state": "AlertHistory1",
                            "bytes": "0-7",
                            "order": "little",
                            "json": "uint64",
                            "generate": {
                                "mask": "0xFFFFFFFFFFFFFF00"
                            }
                        }
                    ],
                    "2": [
                        {
                            "state": "AlertHistory2",
                            "bytes": "0-7",
                            "order": "little",
                            "json": "uint64",
                            "generate": {
                                "mask": "0xFF7FFFFFFFFFFF00"
                            }
                        }
                    ],
                    "3": [
                        {
                            "state": "AlertHistory3",
                            "bytes": "0-7",
                            "order": "little",
                            "json": "uint64",
                            "generate": {
                                "mask": "0xFF7FFFFFFFFFFF00"
                            }
                        }
                    ]
                }
            }
        },
        "0x126": {
            "length": 8,
            "minLength": 2,
            "checked": "parse",
            "fields": [
                {
                    "state": "GearBoxSelection",
                    "byte": 1,
                    "bits": "4-7"
                }
            ]
        },
        "0x128": {
            "length": 8,
            "checked": "parse",
            "note": "door_open (\"any door\") isn't read: the doors come from 0x236",
            "fields": [
                {
                    "state": "CarSignalLights.drl",
                    "byte": 0,
                    "bits": "0"
                },
                {
                    "state": "CarSignalLights.left_turn_indicator",
                    "byte": 0,
                    "bits": "1"
                },
                {
                    "state": "CarSignalLights.right_turn_indicator",
                    "byte": 0,
                    "bits": "2"
                },
                {
                    "state": "CarSignalLights.rear_foglight",
                    "byte": 0,
                    "bits": "3"
                },
                {
                    "state": "CarSignalLights.front_foglight",
                    "byte": 0,
                    "bits": "4"
                },
                {
                    "state": "CarSignalLights.high_beam_on",
                    "byte": 0,
                    "bits": "5"
                },
                {
                    "state": "CarSignalLights.low_beam_on",
                    "byte": 0,
                    "bits": "6"
                },
                {
                    "state": "CarSignalLights.parking_light_indicator",
                    "byte": 0,
                    "bits": "7"
                },
                {
                    "state": "GearBlinking",
                    "byte": 1,
                    "bits": "0"
                },
                {
                    "state": "GearPositionInDriving",
                    "byte": 1,
                    "bits": "1-3"
                },
                {
                    "state": "GearPositionCmb",
                    "byte": 1,
                    "bits": "4-7"
                },
                {
                    "state": "GearBoxSelection",
                    "byte": 2,
                    "bits": "0-1"
                },
                {
                    "state": "RecommendedGearDirection",
                    "byte": 2,
                    "bits": "2-3"
                },
                {
                    "state": "GearBoxMode",
                    "byte": 2,
                    "bits": "4-6"
                },
                {
                    "state": "RecommendedGearBlinking",
                    "byte": 2,
                    "bits": "7"
                },
                {
                    "state": "CarSignalLights.fse_inhibited",
                    "byte": 3,
                    "bits": "0"
                },
                {
                    "state": "CarSignalLights.handbrake_signal",
                    "byte": 3,
                    "bits": "1"
                },
                {
                    "state": "CarSignalLights.foot_on_break_indicator",
                    "byte": 3,
                    "bits": "2-3"
                },
                {
                    "state": "CarSignalLights.passenger_airbag_activated",
                    "byte": 3,
                    "bits": "4"
                },
                {
                    "state": "CarSignalLights.child_security_active",
                    "byte": 3,
                    "bits": "5"
                },
                {
                    "state": "CarSignalLights.stop_light",
                    "byte": 3,
                    "bits": "6"
                },
                {
                    "state": "CarSignalLights.service_indicator_exclamation",
                    "byte": 3,
                    "bits": "7"
                },
                {
                    "state": "CarSignalLights.suspension_status",
                    "byte": 4,
                    "bits": "0"
                },
                {
                    "state": "CarSignalLights.esp_in_progress",
                    "byte": 4,
                    "bits": "1"
                },
                {
                    "state": "CarSignalLights.esp_inactivated",
                    "byte": 4,
                    "bits": "2"
                },
                {
                    "state": "CarSignalLights.operation_indicator_light_blinking",
                    "byte": 4,
                    "bits": "4"
                },
                {
                    "state": "CarSignalLights.operation_indicator_light_on",
                    "byte": 4,
                    "bits": "5"
                },
                {
                    "state": "CarSignalLights.diesel_pre_heating",
                    "byte": 4,
                    "bits": "7"
                },
                {
                    "state": "CarSignalLights.row1_rl_seatbelt_forgotten",
                    "byte": 5,
                    "bits": "0"
                },
                {
                    "state": "CarSignalLights.scr_indicator",
                    "byte": 5,
                    "bits": "1-2"
                },
                {
                    "state": "CarSignalLights.passenger_seatbelt_warning_blinking",
                    "byte": 5,
                    "bits": "3"
                },
                {
                    "state": "CarSignalLights.passenger_seatbelt_warning",
                    "byte": 5,
                    "bits": "4"
                },
                {
                    "state": "CarSignalLights.driver_seatbelt_warning_blinking",
                    "byte": 5,
                    "bits": "5"
                },
                {
                    "state": "CarSignalLights.driver_seatbelt_warning",
                    "byte": 5,
                    "bits": "6"
                },
                {
                    "state": "CarSignalLights.fuel_level_low",
                    "byte": 5,
                    "bits": "7"
                },
                {
                    "state": "CarSignalLights.activate_front_passenger_protection",
                    "byte": 6,
                    "bits": "0"
                },
                {
                    "state": "CarSignalLights.warning_light_active",
                    "byte": 6,
                    "bits": "1"
                },
                {
                    "state": "CarSignalLights.cmb_active",
                    "byte": 6,
                    "bits": "2"
                },
                {
                    "state": "CarSignalLights.row1_rr_seatbelt_forgotten_blinking",
                    "byte": 6,
                    "bits": "3"
                },
                {
                    "state": "CarSignalLights.row1_rr_seatbelt_forgotten",
                    "byte": 6,
                    "bits": "4"
                },
                {
                    "state": "CarSignalLights.row1_rc_seatbelt_forgotten_blinking",
                    "byte": 6,
                    "bits": "5"
                },
                {
                    "state": "CarSignalLights.row1_rc_seatbelt_forgotten",
                    "byte": 6,
                    "bits": "6"
                },
                {
                    "state": "CarSignalLights.row1_rl_seatbelt_forgotten_blinking",
                    "byte": 6,
                    "bits": "7"
                },
                {
                    "state": "CarSignalLights.change_personalization",
                    "byte": 7,
                    "bits": "0"
                },
                {
                    "state": "CarSignalLights.change_color",
                    "byte": 7,
                    "bits": "1"
                },
                {
                    "state": "CarSignalLights.ready_lamp",
                    "byte": 7,
                    "bits": "2"
                },
                {
                    "state": "CarSignalLights.minc_blinking",
                    "byte": 7,
                    "bits": "3"
                },
                {
                    "state": "CarSignalLights.foot_on_clutch",
                    "byte": 7,
                    "bits": "4-5"
                }
            ]
        },
        "0x161": {
            "length": 8,
            "minLength": 7,
            "checked": "parse",
            "fields": [
                {
                    "state": "EngineOilTemperature",
                    "byte": 2
                },
                {
                    "state": "FuelLevel",
                    "byte": 3
                },
                {
                    "state": "FuelTankCapacity",
                    "byte": 4,
                    "bits": "1-7"
                },
                {
                    "state": "FUEL_TANK_CAPACITY_IN_LITERS",
                    "byte": 4,
                    "bits": "1-7",
                    "json": false,
                    "note": "a bridge setting, set from the car's value"
                },
                {
                    "state": "EngineOilLevel",
                    "byte": 6
                }
            ]
        },
        "0x168": {
            "length": 8,
            "minLength": 7,
            "checked": "parse",
            "note": "auto_wiping_active is read into the lamp; AutoWipingActive comes from 0x2E1",
            "fields": [
                {
                    "state": "CarIndicatorLights.dsg_fault",
                    "byte": 0,
                    "bits": "0"
                },
                {
                    "state": "CarIndicatorLights.engine_cold",
                    "byte": 0,
                    "bits": "1"
                },
                {
                    "state": "CarIndicatorLights.break_fluid_alert",
                    "byte": 0,
                    "bits": "2"
                },
                {
                    "state": "CarIndicatorLights.oil_pressure_alert",
                    "byte": 0,
                    "bits": "3"
                },
                {
                    "state": "CarIndicatorLights.oil_level_alert",
                    "byte": 0,
                    "bits": "4"
                },
                {
                    "state": "CarIndicatorLights.coolant_level_alert",
                    "byte": 0,
                    "bits": "5"
                },
                {
                    "state": "CarIndicatorLights.number_of_gears",
                    "byte": 0,
                    "bits": "6"
                },
                {
                    "state": "CarIndicatorLights.coolant_temp_max",
                    "byte": 0,
                    "bits": "7"
                },
                {
                    "state": "CarIndicatorLights.max_rpm_2",
                    "byte": 1,
                    "bits": "1"
                },
                {
                    "state": "CarIndicatorLights.max_rpm_1",
                    "byte": 1,
                    "bits": "2"
                },
                {
                    "state": "CarIndicatorLights.auto_wiping_active",
                    "byte": 1,
                    "bits": "3"
                },
                {
                    "state": "CarIndicatorLights.fap_clogged",
                    "byte": 1,
                    "bits": "4"
                },
                {
                    "state": "CarIndicatorLights.antipollution_fault",
                    "byte": 1,
                    "bits": "5"
                },
                {
                    "state": "CarIndicatorLights.tyre_punctured",
                    "byte": 1,
                    "bits": "6"
                },
                {
                    "state": "CarIndicatorLights.tyre_pressure_low",
                    "byte": 1,
                    "bits": "7"
                },
                {
                    "state": "CarIndicatorLights.generator_fault",
                    "byte": 2,
                    "bits": "0"
                },
                {
                    "state": "CarIndicatorLights.battery_charge_fault",
                    "byte": 2,
                    "bits": "1"
                },
                {
                    "state": "CarIndicatorLights.serious_suspension_fault",
                    "byte": 2,
                    "bits": "2"
                },
                {
                    "state": "CarIndicatorLights.serious_ref_ehb_fault",
                    "byte": 2,
                    "bits": "3"
                },
                {
                    "state": "CarIndicatorLights.mil",
                    "byte": 3,
                    "bits": "1"
                },
                {
                    "state": "CarIndicatorLights.brake_pad_fault",
                    "byte": 3,
                    "bits": "2"
                },
                {
                    "state": "CarIndicatorLights.gearbox_fault",
                    "byte": 3,
                    "bits": "3"
                },
                {
                    "state": "CarIndicatorLights.esp_fault",
                    "byte": 3,
                    "bits": "4"
                },
                {
                    "state": "CarIndicatorLights.abs_fault",
                    "byte": 3,
                    "bits": "5"
                },
                {
                    "state": "CarIndicatorLights.fse_tightening_fault",
                    "byte": 3,
                    "bits": "6"
                },
                {
                    "state": "CarIndicatorLights.fse_system_fault",
                    "byte": 3,
                    "bits": "7"
                },
                {
                    "state": "CarIndicatorLights.stt_lamp_status",
                    "byte": 4,
                    "bits": "0-1"
                },
                {
                    "state": "CarIndicatorLights.power_steering_fault",
                    "byte": 4,
                    "bits": "2"
                },
                {
                    "state": "CarIndicatorLights.caar_lamp_status",
                    "byte": 4,
                    "bits": "3-4"
                },
                {
                    "state": "CarIndicatorLights.curve_code_fault",
                    "byte": 4,
                    "bits": "6"
                },
                {
                    "state": "CarIndicatorLights.water_in_diesel",
                    "byte": 4,
                    "bits": "7"
                },
                {
                    "state": "CarIndicatorLights.gearbox_position",
                    "byte": 6,
                    "bits": "1-4"
                },
                {
                    "state": "CarIndicatorLights.authorize_vth",
                    "byte": 6,
                    "bits": "7"
                }
            ]
        },
        "0x1A1": {
            "length": 8,
            "checked": "both",
            "periodMs": 200,
            "offsetMs": 110,
            "generate": {
                "transform": "doorsPopup"
            },
            "conditions": {
                "doorsPopup": [
                    {
                        "byte": 0,
                        "equals": "0x80"
                    },
                    {
                        "byte": 1,
                        "equals": "0xDE"
                    }
                ]
            },
            "fields": [
                {
                    "state": "DisplayMessage",
                    "bytes": "0-7",
                    "order": "little",
                    "json": "uint64"
                },
                {
                    "state": "DoorStatus.hood_open",
                    "byte": 3,
                    "bits": "2",
                    "generate": false,
                    "when": "doorsPopup"
                },
                {
                    "state": "DoorStatus.trunk_open",
                    "byte": 3,
                    "bits": "3",
                    "generate": false,
                    "when": "doorsPopup"
                },
                {
                    "state": "DoorStatus.rear_left_door_open",
                    "byte": 3,
                    "bits": "4",
                    "generate": false,
                    "when": "doorsPopup"
                },
                {
                    "state": "DoorStatus.rear_right_door_open",
                    "byte": 3,
                    "bits": "5",
                    "generate": false,
                    "when": "doorsPopup"
                },
                {
                    "state": "DoorStatus.front_left_door_open",
                    "byte": 3,
                    "bits": "6",
                    "generate": false,
                    "when": "doorsPopup"
                },
                {
                    "state": "DoorStatus.front_right_door_open",
                    "byte": 3,
                    "bits": "7",
                    "generate": false,
                    "when": "doorsPopup"
                },
                {
                    "state": "DoorStatus.fuel_flap_open",
                    "byte": 4,
                    "bits": "6",
                    "generate": false,
                    "when": "doorsPopup"
                }
            ]
        },
        "0x221": {
            "length": 8,
            "minLength": 7,
            "checked": "parse",
            "fields": [
                {
                    "state": "LeftStickButtonPushed",
                    "byte": 0,
                    "bits": "0"
                },
                {
                    "state": "RightStickButtonPushed",
                    "byte": 0,
                    "bits": "3"
                },
                {
                    "state": "InvalidRemainingRange",
                    "byte": 0,
                    "bits": "6"
                },
                {
                    "state": "InvalidConsumption",
                    "byte": 0,
                    "bits": "7"
                },
                {
                    "state": "InstantConsumption",
                    "bytes": "1-2"
                },
                {
                    "state": "RemainingRange",
                    "bytes": "3-4"
                },
                {
                    "state": "TotalRange",
                    "bytes": "5-6"
                }
            ]
        },
        "0x227": {
            "length": 8,
            "minLength": 4,
            "checked": "parse",
            "fields": [
                {
                    "state": "CarLedStatusByte1",
                    "byte": 0
                },
                {
                    "state": "CarLedStatusByte2",
                    "byte": 1
                },
                {
                    "state": "CarLedStatusByte3",
                    "byte": 2
                },
                {
                    "state": "CarLedStatusByte4",
                    "byte": 3
                }
            ]
        },
        "0x228": {
            "length": 8,
            "minLength": 3,
            "checked": "parse",
            "fields": [
                {
                    "state": "CruiseControlSpeed",
                    "bytes": "0-1"
                },
                {
                    "state": "CruiseControlActivateFunction",
                    "byte": 2,
                    "bits": "2"
                },
                {
                    "state": "CruiseControlStatusOfSelectedFunction",
                    "byte": 2,
                    "bits": "3-5"
                },
                {
                    "state": "CruiseControlSelectedFunction",
                    "byte": 2,
                    "bits": "6-7"
                }
            ]
        },
        "0x236": {
            "length": 8,
            "checked": "parse",
            "fields": [
                {
                    "state": "EconomyMode",
                    "byte": 0,
                    "bits": "4-7",
                    "parse": {
                        "map": {
                            "1": 1,
                            "default": 0
                        }
                    },
                    "note": "electric network status 1 = eco"
                },
                {
                    "state": "DoorStatus.front_left_door_open",
                    "byte": 5,
                    "bits": "6"
                },
                {
                    "state": "DoorStatus.trunk_open",
                    "byte": 5,
                    "bits": "7"
                },
                {
                    "state": "DoorStatus.rear_window_open",
                    "byte": 7,
                    "bits": "0"
                },
                {
                    "state": "DoorStatus.front_right_door_open",
                    "byte": 7,
                    "bits": "1"
                },
                {
                    "state": "DoorStatus.rear_left_door_open",
                    "byte": 7,
                    "bits": "4"
                },
                {
                    "state": "DoorStatus.rear_right_door_open",
                    "byte": 7,
                    "bits": "5"
                }
            ]
        },
        "0x261": {
            "length": 8,
            "minLength": 7,
            "checked": "parse",
            "fields": [
                {
                    "state": "Trip2Speed",
                    "byte": 0
                },
                {
                    "state": "Trip2Distance",
                    "bytes": "1-2"
                },
                {
                    "state": "Trip2Consumption",
                    "bytes": "3-4"
                },
                {
                    "state": "Trip2LastResetSince",
                    "bytes": "5-6"
                }
            ]
        },
        "0x276": {
            "length": 8,
            "minLength": 7,
            "checked": "parse",
            "fields": [
                {
                    "state": "Year",
                    "byte": 0,
                    "bits": "0-6",
                    "parse": {
                        "add": 2000
                    }
                },
                {
                    "state": "TIME_FORMAT_24H",
                    "byte": 0,
                    "bits": "7",
                    "json": false,
                    "note": "a bridge setting, not in carstate.json"
                },
                {
                    "state": "Month",
                    "byte": 1,
                    "bits": "0-3"
                },
                {
                    "state": "MDay",
                    "byte": 2,
                    "bits": "0-5"
                },
                {
                    "state": "Hour",
                    "byte": 3,
                    "bits": "0-4"
                },
                {
                    "state": "Minute",
                    "byte": 4,
                    "bits": "0-5"
                },
                {
                    "state": "UreaRemaining",
                    "bytes": "5-6",
                    "order": "little",
                    "width": 14
                },
                {
                    "state": "ShowUreaRemaining",
                    "byte": 6,
                    "bits": "7"
                }
            ]
        },
        "0x2A1": {
            "length": 8,
            "minLength": 7,
            "checked": "parse",
            "fields": [
                {
                    "state": "Trip1Speed",
                    "byte": 0
                },
                {
                    "state": "Trip1Distance",
                    "bytes": "1-2"
                },
                {
                    "state": "Trip1Consumption",
                    "bytes": "3-4"
                },
                {
                    "state": "Trip1LastResetSince",
                    "bytes": "5-6"
                }
            ]
        },
        "0x2B6": {
            "length": 8,
            "checked": "parse",
            "fields": [
                {
                    "state": "VIN_FOR_HEADUNIT[9-16]",
                    "bytes": "0-7",
                    "order": "little",
                    "json": false,
                    "note": "VIN characters 10-17"
                }
            ]
        },
        "0x2E1": {
            "length": 8,
            "minLength": 2,
            "checked": "parse",
            "fields": [
                {
                    "state": "DeadlockActive",
                    "byte": 0,
                    "bits": "0-1",
                    "parse": {
                        "map": {
                            "3": 1,
                            "default": 0
                        }
                    }
                },
                {
                    "state": "AutoHeadlampActive",
                    "byte": 0,
                    "bits": "2-3",
                    "parse": {
                        "map": {
                            "3": 1,
                            "default": 0
                        }
                    }
                },
                {
                    "state": "PassengerAirbag",
                    "byte": 0,
                    "bits": "4-5",
                    "parse": {
                        "map": {
                            "1": 1,
                            "default": 0
                        }
                    },
                    "note": "1 = airbag not activated"
                },
                {
                    "state": "AutoWipingActive",
                    "byte": 1,
                    "bits": "2-3",
                    "parse": {
                        "map": {
                            "3": 1,
                            "default": 0
                        }
                    }
                },
                {
                    "state": "EspDeactivated",
                    "byte": 1,
                    "bits": "4-5",
                    "parse": {
                        "map": {
                            "1": 1,
                            "default": 0
                        }
                    }
                }
            ]
        },
        "0x336": {
            "length": 8,
            "minLength": 3,
            "checked": "parse",
            "fields": [
                {
                    "state": "VIN_FOR_HEADUNIT[0-2]",
                    "bytes": "0-2",
                    "order": "little",
                    "json": false,
                    "note": "VIN characters 1-3"
                }
            ]
        },
        "0x350": {
            "length": 8,
            "checked": "both",
            "minLength": 7,
            "periodMs": 490,
            "offsetMs": 25,
            "fields": [
                {
                    "byte": 0,
                    "bits": "0-1",
                    "parse": false,
                    "generate": {
                        "const": 1
                    }
                },
                {
                    "state": "AirConditionerStatus.IsHeatingPanelOn",
                    "byte": 0,
                    "bits": "2-3",
                    "parse": {
                        "map": {
                            "2": 0,
                            "default": 1
                        }
                    },
                    "generate": {
                        "map": {
                            "0": 2,
                            "default": 0
                        }
                    }
                },
                {
                    "state": "AirConEvaporatorTemperature1",
                    "byte": 1
                },
                {
                    "state": "AirConEvaporatorTemperature2",
                    "byte": 2
                },
                {
                    "state": "AirConLeftTemperature",
                    "byte": 3,
                    "bits": "0-4"
                },
                {
                    "state": "AirConMonoMode",
                    "byte": 3,
                    "bits": "6"
                },
                {
                    "state": "AirConRightTemperature",
                    "byte": 4,
                    "bits": "0-4"
                },
                {
                    "state": "AirConditionerStatus.FanSpeed",
                    "byte": 5,
                    "bits": "0-3",
                    "transform": "fanSpeed"
                },
                {
                    "state": "AirConditionerStatus.Direction",
                    "byte": 6,
                    "bits": "4-7"
                },
                {
                    "byte": 6,
                    "bits": "0-3",
                    "parse": false,
                    "generate": {
                        "state": "AirConditionerStatus.Direction"
                    }
                },
                {
                    "byte": 7,
                    "parse": false,
                    "generate": {
                        "const": 0
                    }
                }
            ]
        },
        "0x3B6": {
            "length": 8,
            "minLength": 6,
            "checked": "parse",
            "fields": [
                {
                    "state": "VIN_FOR_HEADUNIT[3-8]",
                    "bytes": "0-5",
                    "order": "little",
                    "json": false,
                    "note": "VIN characters 4-9"
                }
            ]
        },
        "0x3E7": {
            "length": 8,
            "minLength": 5,
            "checked": "parse",
            "fields": [
                {
                    "state": "MaintenanceSignTime",
                    "byte": 0,
                    "bits": "2"
                },
                {
                    "state": "MaintenanceSignKm",
                    "byte": 0,
                    "bits": "3"
                },
                {
                    "state": "MaintenanceSignKmBlinking",
                    "byte": 0,
                    "bits": "4"
                },
                {
                    "state": "WrenchIcon",
                    "byte": 0,
                    "bits": "5"
                },
                {
                    "state": "IsMaintenanceDue",
                    "byte": 0,
                    "bits": "7"
                },
                {
                    "state": "MaintenanceTime",
                    "bytes": "1-2"
                },
                {
                    "state": "MaintenanceKilometers",
                    "bytes": "3-4"
                },
                {
                    "state": "MaintenanceSignTimeBlinking",
                    "parse": {
                        "const": 0
                    },
                    "generate": false,
                    "note": "the frame has one blinking bit for both signs (MaintenanceSignKmBlinking)"
                }
            ]
        }
    }
};
