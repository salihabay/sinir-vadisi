import type { RamSpriteKey, UnitPoseFrames, UnitSpriteKey } from './unitSprites'

const ramFrames: UnitPoseFrames = [[0, 0, 512, 512], [512, 0, 512, 512], [0, 512, 512, 512], [512, 512, 512, 512]]

// Bottom edge of the nearest wheel in each source pose: idle, stride-a, stride-b, action.
export const ramWheelBaselines: Record<RamSpriteKey, readonly [number, number, number, number]> = {
  'zirve-ram': [491, 491, 492, 491],
  'yesil-ram': [492, 492, 492, 492],
  'kum-ram': [492, 492, 492, 492],
}

// Source rectangles exclude the transparent gutters between painted poses.
export const unitAtlasFrames: Record<UnitSpriteKey, UnitPoseFrames> = {
  'zirve-ram': ramFrames,
  'yesil-ram': ramFrames,
  'kum-ram': ramFrames,
  'zirve-worker': [[107, 10, 167, 313], [475, 12, 199, 310], [869, 13, 195, 311], [1234, 47, 221, 269]],
  'zirve-guard': [[100, 347, 194, 324], [462, 347, 208, 321], [864, 351, 188, 320], [1217, 340, 256, 331]],
  'zirve-archer': [[106, 691, 171, 325], [471, 688, 193, 327], [856, 686, 202, 336], [1189, 671, 329, 345]],
  'yesil-worker': [[110, 7, 149, 320], [479, 13, 209, 312], [854, 14, 192, 308], [1235, 33, 205, 287]],
  'yesil-guard': [[85, 347, 202, 326], [431, 349, 262, 320], [828, 351, 217, 317], [1169, 363, 310, 309]],
  'yesil-archer': [[96, 683, 173, 336], [466, 681, 202, 336], [851, 681, 193, 335], [1204, 674, 308, 340]],
  'kum-worker': [[96, 10, 198, 318], [476, 13, 203, 314], [857, 13, 194, 315], [1230, 41, 245, 280]],
  'kum-guard': [[96, 348, 196, 325], [472, 351, 200, 317], [863, 351, 186, 322], [1212, 349, 259, 312]],
  'kum-archer': [[100, 692, 172, 323], [466, 692, 205, 322], [861, 695, 186, 321], [1205, 688, 249, 322]],
  'rock-guard': [[22, 70, 478, 584], [556, 70, 500, 598], [1120, 70, 463, 592], [1632, 109, 526, 529]],
  'grove-raider': [[16, 23, 448, 662], [566, 38, 498, 626], [1107, 39, 469, 629], [1648, 109, 517, 558]],
  'sand-rider': [[3, 103, 492, 521], [513, 105, 585, 501], [1105, 99, 444, 521], [1600, 96, 566, 532]],
}
