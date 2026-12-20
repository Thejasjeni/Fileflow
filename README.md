# FileFlow

**Convert files privately, right in your browser.**

FileFlow is a clean, open-source file conversion app. The current version supports image conversion, image compression, combining images into a PDF, and rendering PDF pages as PNG images.

> **Privacy by design:** files are processed locally in your browser. FileFlow does not upload your files to a server.

## Features

- Convert PNG, JPEG, and WebP images between supported formats.
- Compress images with an adjustable quality setting.
- Combine multiple images into one PDF.
- Convert PDF pages into PNG images.
- Download converted files individually.
- Drag-and-drop upload and a responsive interface.
- No account, backend, or API key required.

## Supported conversions

| Input | Output |
| --- | --- |
| PNG, JPEG, WebP | PNG, JPEG, WebP |
| Multiple images | One PDF |
| PDF | PNG pages |

**Notes:** PDF-to-PNG conversion renders pages at 1.5× scale. Very large PDFs may use significant browser memory. Animated images, HEIC/HEIF, SVG, video, and audio conversion are not included in this MVP.

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Run locally

```bash
git clone https://github.com/YOUR_USERNAME/fileflow.git
cd fileflow
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

## Production build

```bash
npm run build
npm run preview
```

The production files are generated in `dist/`.

## Project structure

```text
fileflow/
├── public/
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   └── styles.css
├── .gitignore
├── index.html
├── LICENSE
├── package.json
├── README.md
├── tsconfig.app.json
├── tsconfig.json
└── vite.config.ts
```

## Privacy

All conversion operations happen on the client using browser APIs and bundled libraries. Files are not intentionally transmitted by this app. If you deploy the site, your hosting provider may still collect standard request metadata; review its privacy policy.

## Contributing

Issues and pull requests are welcome. For substantial changes, open an issue first to discuss the proposal.

1. Fork the repository.
2. Create a branch: `git checkout -b feat/my-improvement`.
3. Make and test your changes.
4. Run `npm run build`.
5. Open a pull request.

## License

Released under the [MIT License](LICENSE).
