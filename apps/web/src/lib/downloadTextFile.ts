/** Saves a file through the browser's own download. */
export function downloadFile(filename: string, contents: Blob): void {
  const url = URL.createObjectURL(contents);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

export function downloadTextFile(filename: string, contents: string, type: string): void {
  downloadFile(filename, new Blob([contents], { type }));
}
