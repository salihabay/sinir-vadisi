import { map } from '../simulation/battlefield'

export const terrainMaterialKeys = ['valley-grass', 'valley-earth'] as const
export const terrainOverviewScale = 0.25

const repeatSize = 320
const macroWidth = map.width * terrainOverviewScale
const macroHeight = map.height * terrainOverviewScale

function canvas(width: number, height: number): CanvasRenderingContext2D {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  return element.getContext('2d')!
}

function worldTransform(ctx: CanvasRenderingContext2D, x: number, y: number, density: number): void {
  ctx.setTransform(density, 0, 0, density, -x * density, -y * density)
}

// Mirrored copies make the edges continuous while retaining the original brushwork.
function material(image: HTMLImageElement, density: number, strength = 1): HTMLCanvasElement {
  const side = repeatSize * density
  const ctx = canvas(side * 2, side * 2)
  ctx.imageSmoothingQuality = 'high'
  if (strength < 1) {
    const sample = canvas(1, 1)
    sample.imageSmoothingQuality = 'high'
    sample.drawImage(image, 0, 0, 1, 1)
    const [r, g, b] = sample.getImageData(0, 0, 1, 1).data
    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.fillRect(0, 0, side * 2, side * 2)
    ctx.globalAlpha = strength
  }
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      ctx.setTransform(col ? -1 : 1, 0, 0, row ? -1 : 1, col * side * 2, row * side * 2)
      ctx.drawImage(image, 0, 0, side, side)
    }
  }
  return ctx.canvas
}

function terrainLight(): HTMLCanvasElement {
  const ctx = canvas(macroWidth, macroHeight)
  worldTransform(ctx, 0, 0, terrainOverviewScale)
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, map.width, map.height)
  const regions = [
    [480, 660, 1020, 560, '#b7a773'], [1460, 420, 980, 580, '#427961'],
    [3080, 550, 1050, 790, '#4b8a74'], [3910, 760, 870, 510, '#bdab7b'],
    [1220, 1750, 870, 760, '#a6af7e'], [2460, 1480, 1200, 630, '#cab383'],
    [3360, 2110, 920, 610, '#436d65'], [820, 2770, 1140, 620, '#69955c'],
    [2450, 2950, 1100, 800, '#b9a775'], [4200, 2880, 1000, 670, '#679c72'],
    [710, 1510, 330, 230, '#677d68'], [1530, 2190, 420, 220, '#b8a26e'],
    [1960, 1120, 480, 280, '#738d75'], [2860, 1765, 520, 275, '#ae9d67'],
    [3620, 1690, 410, 240, '#788a67'], [4130, 2250, 330, 170, '#b49c6c'],
  ] as const
  for (const [x, y, width, height, color] of regions) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(width, height)
    const tint = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    tint.addColorStop(0, color)
    tint.addColorStop(0.38, color + 'b0')
    tint.addColorStop(1, color + '00')
    ctx.fillStyle = tint
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  return ctx.canvas
}

function trailMask(): HTMLCanvasElement {
  const ctx = canvas(macroWidth, macroHeight)
  worldTransform(ctx, 0, 0, terrainOverviewScale)
  const valleyRoad = new Path2D('M -80 2390 C 340 2290 570 2010 1056 1840 C 1370 1724 1710 1790 2015 1560 S 2610 1230 2890 1280 S 3330 1345 3552 1232 S 4230 840 4688 890')
  const paths = [
    [valleyRoad, 33, 0.92],
    [new Path2D('M 700 -55 C 710 410 860 615 1030 780 S 1190 1050 1110 1300 S 955 1585 1056 1840'), 18, 0.76],
    [new Path2D('M 460 3120 C 530 2820 875 2750 1090 2570 S 1450 2210 1750 2240 S 2090 2500 2360 2450 S 2750 2140 2820 1900 S 2900 1510 2890 1280'), 26, 0.83],
    [new Path2D('M 2780 -60 C 2670 450 3150 700 3390 805 S 3640 990 3552 1232 S 3460 1680 3630 1920 S 4130 2220 4670 2145'), 25, 0.84],
    [new Path2D('M 2370 3120 C 2440 2840 2310 2630 2360 2450'), 18, 0.72],
  ] as const
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#fff'
  for (const [path, width, strength] of paths) {
    // Feather the shoulders before laying the worn center of each trail.
    for (const [extra, opacity] of [[22, 0.11], [14, 0.14], [7, 0.24], [0, 0.86]]) {
      ctx.lineWidth = width + extra
      ctx.globalAlpha = strength * opacity
      ctx.stroke(path)
    }
  }
  return ctx.canvas
}

export class TerrainMaterials {
  private readonly light = terrainLight()
  private readonly trails = trailMask()
  private readonly detail: readonly [HTMLCanvasElement, HTMLCanvasElement]
  private readonly overview: readonly [HTMLCanvasElement, HTMLCanvasElement]
  private dirt?: CanvasRenderingContext2D

  constructor(grass: HTMLImageElement, earth: HTMLImageElement, detailDensity: number) {
    this.detail = [material(grass, detailDensity), material(earth, detailDensity)]
    this.overview = [material(grass, terrainOverviewScale, 0.54), material(earth, terrainOverviewScale, 0.75)]
  }

  paint(x: number, y: number, width: number, height: number, density: number): HTMLCanvasElement {
    const output = canvas(width * density, height * density)
    const [grass, earth] = density === terrainOverviewScale ? this.overview : this.detail
    if (!this.dirt) this.dirt = canvas(output.canvas.width, output.canvas.height)
    const dirt = this.dirt
    if (dirt.canvas.width !== output.canvas.width || dirt.canvas.height !== output.canvas.height) {
      dirt.canvas.width = output.canvas.width
      dirt.canvas.height = output.canvas.height
    } else {
      dirt.resetTransform()
      dirt.clearRect(0, 0, dirt.canvas.width, dirt.canvas.height)
      dirt.globalCompositeOperation = 'source-over'
    }
    this.fill(output, grass, x, y, width, height, density)
    this.fill(dirt, earth, x, y, width, height, density)

    const drawRegion = (ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement) => {
      ctx.drawImage(layer, x * terrainOverviewScale, y * terrainOverviewScale,
        width * terrainOverviewScale, height * terrainOverviewScale, x, y, width, height)
    }
    dirt.globalCompositeOperation = 'destination-in'
    drawRegion(dirt, this.trails)
    output.drawImage(dirt.canvas, x, y, width, height)
    output.globalCompositeOperation = 'soft-light'
    drawRegion(output, this.light)
    return output.canvas
  }

  private fill(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement,
    x: number, y: number, width: number, height: number, density: number): void {
    worldTransform(ctx, x, y, density)
    const pattern = ctx.createPattern(image, 'repeat')!
    const scale = 2 * repeatSize / image.width
    pattern.setTransform(new DOMMatrix().scale(scale))
    ctx.fillStyle = pattern
    ctx.fillRect(x, y, width, height)
  }
}
