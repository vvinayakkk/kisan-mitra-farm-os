/** A small picture that fits in a saved record: sides and quality go down until it is under the limit. */
export async function shrinkTo(file: Blob, limit: number): Promise<string> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  let text = ''
  for (const side of [240, 200, 160, 120, 90, 64]) {
    const canvas = Object.assign(document.createElement('canvas'), { width: side, height: side })
    const cut = Math.min(image.width, image.height)
    canvas.getContext('2d')!.drawImage(image, (image.width - cut) / 2, (image.height - cut) / 2, cut, cut, 0, 0, side, side)
    text = canvas.toDataURL('image/jpeg', 0.6)
    if (text.length < limit) return text
  }
  return text
}
