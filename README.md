# SEE-TRUE

SEE-TRUE removes image backgrounds in the browser with U²-Net and ONNX Runtime Web. It accepts PNG, JPG, JPEG and WebP, previews the finished cutout, and exports transparent PNGs or a single ZIP.

[Open SEE-TRUE](https://see-true.vercel.app)

## Run locally

Install Node.js 24 and npm, then run:

```sh
git clone https://github.com/Arjunren/background-remover.git
cd background-remover
npm ci
npm run dev
```

Open the local URL printed by Vite. The first build or dev startup downloads the 4.6 MB U²-Net model and verifies its SHA-256 checksum. It tries the upstream rembg release and then a pinned mirror. The downloaded file is cached under `public/models/` and excluded from Git. See [model notices](public/u2net-notices.txt) for the upstream attribution.

## Use the app

1. Drop images into the upload area, choose them with the file picker, or run the sample.
2. With auto-processing enabled, images start as soon as they join the queue. Turn it off to start an individual image or use **Process all**. Retry or remove a failed image independently.
3. Select a thumbnail and drag the slider to compare the original and cutout. Choose **Show cutout** to see the finished image by itself. The slider also works with the keyboard.
4. Download a transparent PNG for one image or use **Download all as ZIP** to bundle the completed results. The archive holds the successful outputs present when the download starts and gives same-name files distinct names.

## Configuration and limits

- **Environment variables:** No environment variables or API keys are required. Leave the Vercel environment-variable settings empty. Image files are decoded and processed locally in a Web Worker. Browsers request the model and runtime as static files from the same deployment.
- **Input limits:** Up to 16 images per queue, 25 MiB per file, 24 megapixels per image, and 8192 pixels per side. Use a current browser with WebAssembly SIMD and worker `OffscreenCanvas`. Available browser memory affects large uploads and ZIP creation. PNG exports contain a single still frame.
- **Image resolution:** The neural network estimates a foreground mask from a smaller working copy. The worker uses nearby foreground and background colors to refine the edges and reduce color spill before writing a full-size transparent PNG. Inputs with EXIF rotation keep their displayed orientation. The model is trained to find the most salient subject and may miss fine edges or low-contrast subjects.
- **Progress:** Loading the model reports download progress when the server provides a content length. Inference and PNG encoding report their current stage. Processing is sequential to keep CPU and memory use manageable.

## Build and test

```sh
npm run build
npm run preview
npx playwright install chromium
npm test
```

The browser tests use the production build and real model. They exercise the file picker, drag-and-drop, batch failure isolation, the comparison slider, PNG dimensions and alpha, ZIP filename collisions, mobile layout and theme persistence. Set `TEST_BASE_URL` to run the same tests against a deployed URL. Set `PLAYWRIGHT_CHANNEL` to use an installed Chromium channel such as `msedge`.

## Deploy to Vercel Hobby

1. In your Vercel Hobby account, import `Arjunren/background-remover` as a new project.
2. Keep the Vite framework preset, select Node.js 24.x and use the repository root. The checked-in [Vercel configuration](vercel.json) builds with `npm run build` and serves `dist`.
3. Deploy with no environment variables. Future Git pushes can deploy automatically once GitHub is connected. For CLI deployment, authenticate with `npx vercel login`, then run `npx vercel --prod` from the repository root.

Hosting is static, with no serverless processing or paid inference service. Vercel's Hobby plan is for personal and non-commercial use. [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)

## License

Application source is [MIT](LICENSE). The [U²-Net model notices](public/u2net-notices.txt) cover the model and upstream ONNX distribution. Created by [Arjunren Von](https://github.com/Arjunren).
