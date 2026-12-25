/** A photo small enough to keep with every record: at most `most` pixels wide or high. Empty when it cannot be read. */
export function smallPhoto(source: Blob | string, most = 320): Promise<string> {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  return new Promise<string>(done => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, most / Math.max(img.naturalWidth, img.naturalHeight, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const pen = canvas.getContext("2d");
      if (!pen) return done("");
      pen.fillStyle = "#fff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(img, 0, 0, canvas.width, canvas.height);
      done(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => done("");
    img.src = url;
  }).finally(() => typeof source !== "string" && URL.revokeObjectURL(url));
}
