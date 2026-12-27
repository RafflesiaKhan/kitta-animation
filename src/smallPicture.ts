/** A picture file as a small JPEG data URL, light enough to send with a request. */
export async function smallPicture(file: File, longest = 1024): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error('This picture can’t be read. Choose a PNG, JPG or WebP.'); });
  const scale = Math.min(1, longest / Math.max(picture.width, picture.height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const paper = canvas.getContext('2d')!;
  paper.fillStyle = '#fff'; // see-through parts would turn black
  paper.fillRect(0, 0, canvas.width, canvas.height);
  paper.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.toDataURL('image/jpeg', .85);
}
