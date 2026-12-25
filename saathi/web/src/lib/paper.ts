import { Capacitor } from '@capacitor/core'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

export async function paperPdf(node: HTMLElement, name: string): Promise<void> {
  const canvas = await html2canvas(node, { scale: 2.5, backgroundColor: '#ffffff' })
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const width = 186
  const height = (canvas.height / canvas.width) * width
  for (let top = 0, page = 0; top < height; top += 273, page += 1) {
    if (page) pdf.addPage()
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 12, 12 - top, width, height)
  }
  const file = new File([pdf.output('blob')], name, { type: 'application/pdf' })
  if (Capacitor.isNativePlatform() && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] })
  pdf.save(name)
}
