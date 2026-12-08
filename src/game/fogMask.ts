import { sightColumns, sightRows, type Vision } from './simulation/vision'

export class FogMask {
  readonly canvas = document.createElement('canvas')
  private readonly context: CanvasRenderingContext2D
  private readonly pixels: ImageData
  private readonly feather = new Uint8Array(sightColumns * sightRows)
  private revision = -1

  constructor() {
    this.canvas.width = sightColumns
    this.canvas.height = sightRows
    this.context = this.canvas.getContext('2d')!
    this.pixels = this.context.createImageData(sightColumns, sightRows)
    for (let i = 0; i < sightColumns * sightRows; i++) {
      this.pixels.data[i * 4] = 12
      this.pixels.data[i * 4 + 1] = 19
      this.pixels.data[i * 4 + 2] = 18
    }
  }

  update(vision: Vision): boolean {
    if (this.revision === vision.revision) return false
    this.revision = vision.revision
    const alpha = [253, 125, 0]
    for (let row = 0; row < sightRows; row++) {
      const start = row * sightColumns
      for (let col = 0; col < sightColumns; col++) {
        const i = start + col
        const left = col ? i - 1 : i
        const right = col < sightColumns - 1 ? i + 1 : i
        this.feather[i] = Math.round((alpha[vision.grid[left]] + 2 * alpha[vision.grid[i]] + alpha[vision.grid[right]]) / 4)
      }
    }
    for (let i = 0; i < vision.grid.length; i++) {
      const top = i >= sightColumns ? i - sightColumns : i
      const bottom = i + sightColumns < vision.grid.length ? i + sightColumns : i
      this.pixels.data[i * 4 + 3] = (this.feather[top] + 2 * this.feather[i] + this.feather[bottom]) / 4
    }
    this.context.putImageData(this.pixels, 0, 0)
    return true
  }
}
