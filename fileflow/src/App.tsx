import { useCallback, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine, ArrowRight, Check, ChevronDown, FileImage, FilePlus2,
  FileText, Image as ImageIcon, LockKeyhole, RefreshCw, ShieldCheck,
  Sparkles, Trash2, UploadCloud, X
} from "lucide-react";
import { jsPDF } from "jspdf";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

type Mode = "image" | "pdf" | "extract";
type Format = "png" | "jpeg" | "webp";
type OutputItem = { name: string; url: string; size: number };

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const imageTypes = ["image/png", "image/jpeg", "image/webp"];

function App() {
  const [mode, setMode] = useState<Mode>("image");
  const [files, setFiles] = useState<File[]>([]);
  const [format, setFormat] = useState<Format>("webp");
  const [quality, setQuality] = useState(82);
  const [busy, setBusy] = useState(false);
  const [outputs, setOutputs] = useState<OutputItem[]>([]);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const accept = mode === "extract" ? "application/pdf,.pdf" : "image/png,image/jpeg,image/webp";
  const totalSize = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files]);

  const clearOutputs = () => {
    outputs.forEach((item) => URL.revokeObjectURL(item.url));
    setOutputs([]);
  };

  const addFiles = useCallback((incoming: FileList | File[]) => {
    const selected = Array.from(incoming);
    const valid = selected.filter((file) =>
      mode === "extract"
        ? file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
        : imageTypes.includes(file.type)
    );
    if (valid.length !== selected.length) {
      setError(mode === "extract"
        ? "Please choose a PDF file."
        : "Use PNG, JPEG, or WebP images.");
    } else {
      setError("");
    }
    if (valid.length) {
      clearOutputs();
      setFiles((current) => [...current, ...valid].slice(0, mode === "extract" ? 1 : 20));
    }
  }, [mode, outputs]);

  const removeFile = (index: number) => {
    setFiles((current) => current.filter((_, i) => i !== index));
    clearOutputs();
  };

  const reset = () => {
    setFiles([]);
    setError("");
    clearOutputs();
    if (inputRef.current) inputRef.current.value = "";
  };

  const loadImage = (file: File): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Could not read ${file.name}`)); };
      image.src = url;
    });

  const convertImage = async (file: File): Promise<OutputItem> => {
    const image = await loadImage(file);
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not create a canvas.");
    if (format === "jpeg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => result ? resolve(result) : reject(new Error(`Could not convert ${file.name}`)),
        `image/${format}`,
        quality / 100
      );
    });
    const base = file.name.replace(/\.[^.]+$/, "") || "converted-image";
    return {
      name: `${base}.${format === "jpeg" ? "jpg" : format}`,
      url: URL.createObjectURL(blob),
      size: blob.size
    };
  };

  const imagesToPdf = async (): Promise<OutputItem> => {
    const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4", compress: true });
    for (let index = 0; index < files.length; index++) {
      const image = await loadImage(files[index]);
      if (index > 0) pdf.addPage();
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const scale = Math.min(pageWidth / image.naturalWidth, pageHeight / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare an image for the PDF.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG",
        (pageWidth - width) / 2, (pageHeight - height) / 2, width, height);
    }
    const blob = pdf.output("blob");
    return { name: "fileflow-images.pdf", url: URL.createObjectURL(blob), size: blob.size };
  };

  const pdfToImages = async (file: File): Promise<OutputItem[]> => {
    const data = await file.arrayBuffer();
    const document = await pdfjsLib.getDocument({ data }).promise;
    const result: OutputItem[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not render a PDF page.");
      await page.render({ canvasContext: context, viewport }).promise;
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((value) => value ? resolve(value) : reject(new Error("PNG export failed.")), "image/png")
      );
      result.push({
        name: `${file.name.replace(/\.pdf$/i, "") || "document"}-page-${pageNumber}.png`,
        url: URL.createObjectURL(blob),
        size: blob.size
      });
      page.cleanup();
    }
    await document.destroy();
    return result;
  };

  const processFiles = async () => {
    if (!files.length || busy) return;
    setBusy(true);
    setError("");
    clearOutputs();
    try {
      let result: OutputItem[] = [];
      if (mode === "image") {
        result = await Promise.all(files.map(convertImage));
      } else if (mode === "pdf") {
        result = [await imagesToPdf()];
      } else {
        result = await pdfToImages(files[0]);
      }
      setOutputs(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    reset();
    setMode(next);
  };

  const download = (item: OutputItem) => {
    const anchor = document.createElement("a");
    anchor.href = item.url;
    anchor.download = item.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="FileFlow home">
          <span className="brand-mark"><RefreshCw size={19} strokeWidth={2.8} /></span>
          <span>fileflow<span className="brand-dot">.</span></span>
        </a>
        <div className="topbar-right">
          <span className="privacy-pill"><span className="green-dot" /> 100% local processing</span>
          <a className="github-link" href="https://github.com" target="_blank" rel="noreferrer">GitHub <ArrowRight size={14} /></a>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="eyebrow"><Sparkles size={14} /> SIMPLE. PRIVATE. FREE.</div>
          <h1>Your files,<br /><span>flowing freely.</span></h1>
          <p className="hero-copy">Everything you need to convert and prepare files.<br className="desktop-break" /> No uploads. No accounts. Just get it done.</p>
          <div className="trust-row">
            <span><ShieldCheck size={16} /> Files stay on your device</span>
            <span><LockKeyhole size={15} /> No sign-up required</span>
          </div>
        </section>

        <section className="workspace">
          <div className="workspace-heading">
            <div>
              <p className="section-kicker">YOUR WORKSPACE</p>
              <h2>What would you like to do?</h2>
            </div>
            <span className="step-label">01 <span>/</span> 02</span>
          </div>

          <div className="mode-grid">
            <button className={`mode-card ${mode === "image" ? "active" : ""}`} onClick={() => switchMode("image")}>
              <span className="mode-icon purple"><ImageIcon size={20} /></span>
              <span className="mode-text"><strong>Convert images</strong><small>PNG, JPG, WebP</small></span>
              {mode === "image" && <span className="selected-check"><Check size={13} /></span>}
            </button>
            <button className={`mode-card ${mode === "pdf" ? "active" : ""}`} onClick={() => switchMode("pdf")}>
              <span className="mode-icon orange"><FileText size={20} /></span>
              <span className="mode-text"><strong>Images to PDF</strong><small>Combine images</small></span>
              {mode === "pdf" && <span className="selected-check"><Check size={13} /></span>}
            </button>
            <button className={`mode-card ${mode === "extract" ? "active" : ""}`} onClick={() => switchMode("extract")}>
              <span className="mode-icon blue"><FileImage size={20} /></span>
              <span className="mode-text"><strong>PDF to images</strong><small>Export each page</small></span>
              {mode === "extract" && <span className="selected-check"><Check size={13} /></span>}
            </button>
          </div>

          <div
            className={`dropzone ${dragging ? "dragging" : ""} ${files.length ? "has-files" : ""}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}
          >
            <input ref={inputRef} type="file" accept={accept} multiple={mode !== "extract"} hidden
              onChange={(event) => event.target.files && addFiles(event.target.files)} />
            <div className="upload-icon"><UploadCloud size={25} /></div>
            <h3>Drop your {mode === "extract" ? "PDF" : "files"} here</h3>
            <p>or <button className="browse-button" onClick={() => inputRef.current?.click()}>browse files</button> from your device</p>
            <span className="file-hint">{mode === "extract" ? "PDF · One file at a time" : mode === "pdf" ? "PNG, JPG, WebP · Up to 20 images" : "PNG, JPG, WebP · Up to 20 files"}</span>
          </div>

          {files.length > 0 && (
            <div className="file-list">
              <div className="list-heading"><strong>Selected files <span>({files.length})</span></strong><button onClick={reset}>Clear all</button></div>
              {files.map((file, index) => (
                <div className="file-row" key={`${file.name}-${index}`}>
                  <span className="file-type-icon">{file.type === "application/pdf" ? <FileText size={18} /> : <ImageIcon size={18} />}</span>
                  <span className="file-info"><strong>{file.name}</strong><small>{formatBytes(file.size)}</small></span>
                  <button className="remove-button" aria-label={`Remove ${file.name}`} onClick={() => removeFile(index)}><X size={16} /></button>
                </div>
              ))}
              <div className="total-row">Total size <strong>{formatBytes(totalSize)}</strong></div>
            </div>
          )}

          {mode === "image" && files.length > 0 && (
            <div className="options-panel">
              <div className="option-title"><span>02</span><strong>Conversion settings</strong></div>
              <div className="settings-grid">
                <label className="setting">
                  <span>Output format</span>
                  <div className="select-wrap">
                    <select value={format} onChange={(event) => setFormat(event.target.value as Format)}>
                      <option value="webp">WebP — smaller files</option>
                      <option value="jpeg">JPEG — widely supported</option>
                      <option value="png">PNG — lossless</option>
                    </select><ChevronDown size={16} />
                  </div>
                </label>
                <label className="setting">
                  <span className="quality-label">Quality <strong>{quality}%</strong></span>
                  <input className="quality-slider" type="range" min="10" max="100" value={quality} onChange={(event) => setQuality(Number(event.target.value))} />
                  <small>Applies to JPEG and WebP. PNG ignores quality.</small>
                </label>
              </div>
            </div>
          )}

          {error && <div className="error-message"><span>!</span>{error}</div>}

          <button className="convert-button" disabled={!files.length || busy} onClick={processFiles}>
            {busy ? <><span className="spinner" /> Processing locally...</> : <> {mode === "image" ? "Convert files" : mode === "pdf" ? "Create PDF" : "Extract pages"} <ArrowRight size={18} /></>}
          </button>
          <p className="under-button"><LockKeyhole size={12} /> Your files never leave this browser.</p>

          {outputs.length > 0 && (
            <div className="results-panel">
              <div className="results-heading">
                <div><span className="success-icon"><Check size={15} /></span><strong>All done!</strong><small>{outputs.length} file{outputs.length === 1 ? "" : "s"} ready to download</small></div>
                <button className="clear-results" onClick={clearOutputs}><Trash2 size={14} /> Clear</button>
              </div>
              {outputs.map((item) => (
                <div className="result-row" key={item.url}>
                  <span className="result-file-icon"><FilePlus2 size={18} /></span>
                  <span className="file-info"><strong>{item.name}</strong><small>{formatBytes(item.size)}</small></span>
                  <button className="download-button" onClick={() => download(item)}><ArrowDownToLine size={15} /> Download</button>
                </div>
              ))}
              {outputs.length > 1 && <button className="download-all" onClick={() => outputs.forEach(download)}>Download all files <ArrowDownToLine size={16} /></button>}
            </div>
          )}
        </section>

        <section className="features">
          <div className="feature"><span><LockKeyhole size={18} /></span><strong>Private by default</strong><p>Your files are processed locally. Nothing is uploaded.</p></div>
          <div className="feature"><span><Sparkles size={18} /></span><strong>Simple by design</strong><p>A focused workspace without confusing settings.</p></div>
          <div className="feature"><span><ShieldCheck size={18} /></span><strong>Free & open source</strong><p>Transparent, community-driven, and free to use.</p></div>
        </section>
      </main>

      <footer><a className="footer-brand" href="#">fileflow.</a><span>Made for a more open web.</span><span>© 2026 FileFlow · MIT License</span></footer>
    </div>
  );
}

export default App;
