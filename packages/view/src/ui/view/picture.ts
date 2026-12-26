/** The browser must be asked at once, during the click: the picture arrives later */
export const copyPicture = (picture: Promise<Blob>) =>
  navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })])
