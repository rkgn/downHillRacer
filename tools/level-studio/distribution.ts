import { POWER_UPS } from "../../src/config/gameplay";
import { SKATEBOARDS, STARTER_BOARD } from "../../src/content/equipment";

// Allow for acceleration and carving on a stock board.
export const cruisingSpeed = SKATEBOARDS[STARTER_BOARD].base.maxNormalSpeed * 0.8;
export const magnetRange = cruisingSpeed * POWER_UPS.magnet.duration;
