// Lamp symbols drawn from absolutely placed spans in a 30 × 26 box, so the bundle needs no icon
// font or images. Each shape is [kind, left, top, width, height, radius]: g is a filled box,
// o a ring, tl/tr/tu a left/right/up triangle (sized in styles.js). Colour comes from the tile.
const lamp = ['g', 2, 6, 12, 14, '7px 0 0 7px'];
const rays = tops => tops.map(top => ['g', 17, top, 11, 3]);
const ring = ['o', 3, 1, 24, 24];
const mark = [ring, ['g', 13, 6, 4, 9], ['g', 13, 17, 4, 3]];
const battery = [['g', 3, 8, 24, 14, 2], ['g', 7, 4, 4, 4], ['g', 19, 4, 4, 4]];
const oil = [['g', 4, 13, 20, 9, 2], ['g', 12, 7, 4, 6], ['g', 24, 11, 4, 3]];
const coolant = [['g', 12, 1, 6, 17, 3], ['g', 9, 15, 12, 10, 5]];
const belt = [['g', 11, 1, 8, 8, 4], ['g', 7, 11, 16, 14, '6px 6px 0 0']];

export const SYMBOLS = {
    left_turn_indicator: [['tl', 3, 4], ['g', 15, 10, 11, 6]],
    right_turn_indicator: [['g', 4, 10, 11, 6], ['tr', 15, 4]],
    hazard: [['tl', 0, 4], ['tr', 18, 4]],
    drl: [lamp].concat(rays([6, 12, 18])),
    low_beam_on: [lamp].concat(rays([11, 16, 21])),
    high_beam_on: [lamp].concat(rays([3, 8, 13])),
    front_foglight: [lamp, ['g', 17, 6, 3, 14], ['g', 22, 6, 3, 14]],
    rear_foglight: [['g', 16, 6, 12, 14, '0 7px 7px 0'], ['g', 3, 6, 3, 14], ['g', 8, 6, 3, 14]],
    parking_light_indicator: [['g', 3, 9, 8, 8, 4], ['g', 19, 9, 8, 8, 4]],
    handbrake_signal: mark, stop_light: mark, brake_fluid: mark, brake_pad: mark,
    battery_fault: battery, generator_fault: battery,
    oil_pressure: oil, oil_level: oil,
    coolant_max: coolant, coolant_level: coolant,
    fuel_low: [['g', 6, 3, 13, 21, 2], ['g', 21, 8, 3, 12]],
    drv_belt_warn: belt, pax_belt_warn: belt,
    steering_fault: [ring, ['g', 5, 11, 20, 4]],
    mil: [['g', 4, 7, 22, 13, 2], ['g', 9, 3, 8, 4], ['g', 0, 10, 4, 7], ['g', 26, 10, 4, 7]],
    passive_safety: [['g', 4, 2, 7, 7, 4], ['o', 12, 7, 16, 16]],
    door_open: [['g', 8, 2, 14, 22, 2], ['g', 22, 6, 6, 14]]
};
// Warning lamps without their own symbol share a warning triangle.
export const GENERIC = [['tu', 2, 2]];
