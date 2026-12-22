// =====================================================
// ASCII STUDIO
// Video and GIF to ASCII Animation Converter
// =====================================================


// =====================================================
// 1. HTML ELEMENTS
// =====================================================

const upload = document.getElementById("upload");
const format = document.getElementById("format");
const download = document.getElementById("download");

const video = document.getElementById("video");
const gif = document.getElementById("gif");
const ascii = document.getElementById("ascii");

const resolution = document.getElementById("resolution");
const fps = document.getElementById("fps");

const resolutionValue = document.getElementById("resolutionValue");
const fpsValue = document.getElementById("fpsValue");
const uploadZone = document.getElementById("uploadZone");
const fileMeta = document.getElementById("fileMeta");
const placeholder = document.getElementById("previewPlaceholder");
const audioToggle = document.getElementById("audioToggle");
const audioToggleText = document.getElementById("audioToggleText");
const audioHint = document.getElementById("audioHint");


// =====================================================
// 2. GLOBAL VARIABLES
// =====================================================

const characters = "@%#*+=-:. ";

// Character shade compared with its cell (1 = invisible, 0 = black).
const INK = 0.7;

const canvas = document.createElement("canvas");

const ctx = canvas.getContext("2d", {
    willReadFrequently: true
});

const exportCanvas = document.createElement("canvas");

const exportCtx = exportCanvas.getContext("2d");

let media = null;
let mediaType = "";

let animationId = null;
let lastFrame = 0;

let currentObjectURL = null;

let mediaDuration = 0;

let ffmpegInstance = null;

let isDownloading = false;

// GIF playback (a hidden <img> only gives the canvas its first frame).
const gifCanvas = document.createElement("canvas");
const gifCtx = gifCanvas.getContext("2d");
const patchCanvas = document.createElement("canvas");
const patchCtx = patchCanvas.getContext("2d");
let gifFrames = [];
let gifIndex = -1;
let gifStart = 0;
let gifRestore = null;

// True while the GIF export draws frames itself.
let manualRender = false;


// =====================================================
// 3. STATUS MESSAGE
// =====================================================

const status = document.getElementById("status");


// =====================================================
// 4. HELPER: WAIT
// =====================================================

function wait(milliseconds) {

    return new Promise(resolve => {
        setTimeout(resolve, milliseconds);
    });

}


// =====================================================
// 5. UPLOAD VIDEO OR GIF
// =====================================================

upload.addEventListener("change", function(event) {

    loadFile(event.target.files[0]);

    // Allows choosing the same file again.
    upload.value = "";

});


// Drag and drop
["dragenter", "dragover"].forEach(name => {
    uploadZone.addEventListener(name, event => {
        event.preventDefault();
        uploadZone.classList.add("dragover");
    });
});

["dragleave", "drop"].forEach(name => {
    uploadZone.addEventListener(name, event => {
        event.preventDefault();
        uploadZone.classList.remove("dragover");
    });
});

uploadZone.addEventListener("drop", event => {
    loadFile(event.dataTransfer.files[0]);
});


async function loadFile(file) {

    if (!file || isDownloading) return;

    try {

        // Stop the previous animation.
        cancelAnimationFrame(animationId);

        // Remove previous object URL.
        if (currentObjectURL) {
            URL.revokeObjectURL(currentObjectURL);
        }

        currentObjectURL = URL.createObjectURL(file);

        media = null;
        mediaDuration = 0;

        video.pause();
        video.muted = true;
        setAudioButton(false);
        ascii.innerHTML = "";
        placeholder.hidden = false;
        fileMeta.textContent = "No file selected";

        status.textContent = "Loading media...";


        // ---------------------------------------------
        // VIDEO UPLOAD
        // ---------------------------------------------

        if (file.type.startsWith("video/")) {

            media = video;
            mediaType = "video";

            video.src = currentObjectURL;

            await new Promise((resolve, reject) => {

                video.onloadedmetadata = resolve;

                video.onerror = () => {
                    reject(new Error("Unable to load video."));
                };

            });

            if (!Number.isFinite(video.duration)) {
                throw new Error("Invalid video duration.");
            }

            mediaDuration = video.duration;

            video.currentTime = 0;

            await video.play();

            startAnimation();

        }


        // ---------------------------------------------
        // GIF UPLOAD
        // ---------------------------------------------

        else if (
            file.type === "image/gif" ||
            file.name.toLowerCase().endsWith(".gif")
        ) {

            mediaType = "gif";

            // Read every frame and the real duration.
            mediaDuration = await loadGIF(file);

            media = gifCanvas;

            startAnimation();

        }


        // ---------------------------------------------
        // INVALID FILE
        // ---------------------------------------------

        else {

            throw new Error(
                "Please upload a video or GIF file."
            );

        }


        placeholder.hidden = true;

        fileMeta.textContent =
            `${file.name} · ${(file.size / 1048576).toFixed(1)} MB`;

        const isVideo = mediaType === "video";
        audioToggle.disabled = !isVideo;
        audioHint.textContent = isVideo
            ? "Click to hear it and include it in exports"
            : "Available for video sources";

        status.textContent = "Media loaded successfully!";

        // Update available formats.
        updateFormatOptions();

    }

    catch (error) {

        console.error(error);

        status.textContent = error.message;

        alert(error.message);

    }

}


// =====================================================
// 6. GIF FRAMES
// =====================================================

async function loadGIF(file) {

    // Import GIF parser.
    const {
        parseGIF,
        decompressFrames
    } = await import(
        "https://cdn.jsdelivr.net/npm/gifuct-js@2.1.2/+esm"
    );

    const parsedGIF = parseGIF(await file.arrayBuffer());

    gifFrames = decompressFrames(parsedGIF, true);

    if (!gifFrames.length) {
        throw new Error("Unable to load GIF.");
    }

    gifCanvas.width = parsedGIF.lsd.width;
    gifCanvas.height = parsedGIF.lsd.height;

    gifIndex = -1;
    gifStart = performance.now();
    showGIFFrame(0);

    const totalDuration = gifFrames.reduce(
        (total, frame) => total + (frame.delay || 100),
        0
    );

    return totalDuration / 1000;

}


// Draw the GIF as it looks at the given time.
function showGIFFrame(seconds) {

    let remaining = (seconds % (mediaDuration || Infinity)) * 1000;
    let target = 0;

    while (
        target < gifFrames.length - 1 &&
        remaining >= (gifFrames[target].delay || 100)
    ) {
        remaining -= gifFrames[target].delay || 100;
        target++;
    }

    // Looped back to the start.
    if (target < gifIndex) {
        gifIndex = -1;
    }

    if (gifIndex === -1) {
        gifCtx.clearRect(0, 0, gifCanvas.width, gifCanvas.height);
    }

    while (gifIndex < target) {

        const previous = gifFrames[gifIndex];

        // Apply the previous frame's disposal rule.
        if (previous && previous.disposalType === 2) {
            const d = previous.dims;
            gifCtx.clearRect(d.left, d.top, d.width, d.height);
        }
        else if (previous && previous.disposalType === 3) {
            gifCtx.putImageData(gifRestore, 0, 0);
        }

        const frame = gifFrames[++gifIndex];
        const { left, top, width, height } = frame.dims;

        if (frame.disposalType === 3) {
            gifRestore = gifCtx.getImageData(
                0, 0, gifCanvas.width, gifCanvas.height
            );
        }

        patchCanvas.width = width;
        patchCanvas.height = height;
        patchCtx.putImageData(
            new ImageData(frame.patch, width, height), 0, 0
        );

        gifCtx.drawImage(patchCanvas, left, top);

    }

}


// =====================================================
// 7. UPDATE DOWNLOAD FORMATS
// =====================================================

function updateFormatOptions() {

    const gifOption = [...format.options].find(
        option => option.value === "gif"
    );

    if (!gifOption) return;


    // GIF unavailable above 60 seconds.
    if (mediaDuration > 60) {

        gifOption.disabled = true;

        gifOption.textContent =
            "GIF (Unavailable: over 1 minute)";

        if (format.value === "gif") {
            format.value = "webm";
        }

        status.textContent =
            "GIF download is unavailable for files longer than 1 minute.";

    }

    else {

        gifOption.disabled = false;

        gifOption.textContent = "GIF";

        status.textContent =
            "All download formats are available.";

    }

}


// =====================================================
// 8. START ASCII ANIMATION
// =====================================================

function startAnimation() {

    lastFrame = 0;

    cancelAnimationFrame(animationId);

    animate();

}


// =====================================================
// 9. ASCII ANIMATION ENGINE
// =====================================================

function animate(timestamp = 0) {

    animationId = requestAnimationFrame(animate);

    const interval = 1000 / Number(fps.value);

    if (timestamp - lastFrame < interval) {
        return;
    }

    lastFrame = timestamp;

    if (!media || manualRender) return;

    if (mediaType === "gif") {
        showGIFFrame((performance.now() - gifStart) / 1000);
    }

    renderASCII();

}


// Convert the current picture into ASCII.
function renderASCII() {


    // Get source dimensions.
    const sourceWidth = mediaType === "gif"
        ? media.width
        : media.videoWidth;

    const sourceHeight = mediaType === "gif"
        ? media.height
        : media.videoHeight;

    if (!sourceWidth || !sourceHeight) return;


    // Calculate ASCII dimensions.
    const width = Number(resolution.value);

    const aspectRatio = sourceWidth / sourceHeight;

    const height = Math.max(
        1,
        Math.floor(width / aspectRatio * 0.55)
    );


    canvas.width = width;
    canvas.height = height;


    // Draw source media.
    ctx.drawImage(
        media,
        0,
        0,
        width,
        height
    );


    const imageData = ctx.getImageData(
        0,
        0,
        width,
        height
    );

    const pixels = imageData.data;


    // Prepare export canvas with the same shape as the source.
    // H.264 (MP4) needs an even height.
    const cellWidth = 8;

    exportCanvas.width = width * cellWidth;
    exportCanvas.height =
        Math.max(2, Math.round(exportCanvas.width / aspectRatio / 2) * 2);

    const cellHeight = exportCanvas.height / height;


    exportCtx.font = "bold 12px monospace";

    exportCtx.textBaseline = "middle";

    exportCtx.textAlign = "center";


    let result = "";


    // Convert every pixel into ASCII.
    for (let y = 0; y < height; y++) {

        for (let x = 0; x < width; x++) {

            const index = (y * width + x) * 4;

            const red = pixels[index];

            const green = pixels[index + 1];

            const blue = pixels[index + 2];


            // Calculate brightness.
            const brightness = (
                red * 0.299 +
                green * 0.587 +
                blue * 0.114
            ) / 255;


            const charIndex = Math.floor(
                brightness * (characters.length - 1)
            );

            const character = characters[charIndex];


            // The cell gets the exact source colour, and the
            // character a deeper shade of it so it stays visible.
            const color = `rgb(${red},${green},${blue})`;

            const shade =
                `rgb(${red * INK | 0},${green * INK | 0},${blue * INK | 0})`;


            // Build HTML preview.
            result +=
                `<span style="color:${shade};background:${color}">` +
                `${character === " " ? "&nbsp;" : character}` +
                `</span>`;


            // Draw the cell into the export canvas.
            const top = Math.floor(y * cellHeight);

            exportCtx.fillStyle = color;

            exportCtx.fillRect(
                x * cellWidth,
                top,
                cellWidth,
                Math.ceil((y + 1) * cellHeight) - top
            );

            if (character !== " ") {

                exportCtx.fillStyle = shade;

                exportCtx.fillText(
                    character,
                    (x + 0.5) * cellWidth,
                    (y + 0.5) * cellHeight
                );

            }

        }

        result += "\n";

    }


    // Update browser preview.
    ascii.innerHTML = result;

}


// =====================================================
// 10. RESET VIDEO TO BEGINNING
// =====================================================

async function resetVideo() {

    video.pause();

    if (video.currentTime > 0) {

        await new Promise((resolve, reject) => {

            const timeout = setTimeout(() => {

                cleanup();

                reject(
                    new Error("Video seeking timed out.")
                );

            }, 10000);


            function cleanup() {

                video.removeEventListener(
                    "seeked",
                    onSeeked
                );

                video.removeEventListener(
                    "error",
                    onError
                );

                clearTimeout(timeout);

            }


            function onSeeked() {

                cleanup();

                resolve();

            }


            function onError() {

                cleanup();

                reject(
                    new Error("Unable to seek video.")
                );

            }


            video.addEventListener(
                "seeked",
                onSeeked,
                { once: true }
            );

            video.addEventListener(
                "error",
                onError,
                { once: true }
            );

            video.currentTime = 0;

        });

    }

}


function seekVideo(time) {

    return new Promise((resolve, reject) => {

        const timeout = setTimeout(
            () => reject(new Error("Video seeking timed out.")),
            10000
        );

        video.addEventListener("seeked", () => {
            clearTimeout(timeout);
            resolve();
        }, { once: true });

        video.currentTime = time;

    });

}


// =====================================================
// 11. WEBM RECORDING
// =====================================================

async function exportWebM() {

    if (!media || !mediaDuration || mediaDuration <= 0) {

        throw new Error("Invalid media duration.");

    }


    // Make sure the export canvas is ready.
    if (!exportCanvas.width || !exportCanvas.height) {

        await wait(200);

    }


    // Stop video and reset it.
    if (mediaType === "video") {

        await resetVideo();

    }


    // Capture ASCII canvas.
    const stream = exportCanvas.captureStream(
        Number(fps.value)
    );


    // Add the original audio if it is switched on.
    const capture = video.captureStream || video.mozCaptureStream;

    if (mediaType === "video" && !video.muted && capture) {

        capture.call(video).getAudioTracks().forEach(track => {
            stream.addTrack(track.clone());
        });

    }


    // Find supported video codec.
    const mimeType = [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm"
    ].find(type => MediaRecorder.isTypeSupported(type));


    if (!mimeType) {

        stream.getTracks().forEach(track => track.stop());

        throw new Error(
            "WebM recording is not supported by this browser."
        );

    }


    const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 8000000
    });


    const chunks = [];


    // Wait until recording finishes.
    const finished = new Promise((resolve, reject) => {

        recorder.ondataavailable = event => {

            if (event.data.size > 0) {
                chunks.push(event.data);
            }

        };


        recorder.onerror = event => {

            reject(
                event.error ||
                new Error("Recording failed.")
            );

        };


        recorder.onstop = () => {

            resolve(
                new Blob(chunks, {
                    type: "video/webm"
                })
            );

        };

    });


    try {

        // Start the GIF from its first frame.
        gifStart = performance.now();


        // Start recording BEFORE video playback.
        recorder.start(250);


        // Start video playback.
        if (mediaType === "video") {

            await video.play();

        }


        status.textContent =
            "Recording ASCII animation...";


        // Wait for the complete media duration.
        const startTime = performance.now();

        while (
            performance.now() - startTime <
            mediaDuration * 1000
        ) {

            const elapsed =
                (performance.now() - startTime) / 1000;

            status.textContent =
                `Recording: ${Math.min(
                    100,
                    Math.floor(elapsed / mediaDuration * 100)
                )}%`;

            await wait(100);

        }


        // Stop recorder.
        if (recorder.state === "recording") {

            recorder.stop();

        }


        // Retrieve completed recording.
        const blob = await finished;

        if (!blob.size) {

            throw new Error(
                "The recorded video is empty."
            );

        }

        return blob;

    }

    finally {

        // Always stop recording if something fails.
        if (recorder.state === "recording") {

            recorder.stop();

        }

        // Release recording stream.
        stream.getTracks().forEach(track => {
            track.stop();
        });


        // Restore video preview.
        if (mediaType === "video") {

            video.pause();

            video.currentTime = 0;

            video.play().catch(console.error);

        }

    }

}


// =====================================================
// 12. LOAD FFMPEG
// =====================================================

async function loadFFmpeg() {

    if (ffmpegInstance) {
        return ffmpegInstance;
    }


    status.textContent = "Loading FFmpeg...";


    // Load FFmpeg library.
    if (!window.FFmpeg) {

        const script = document.createElement("script");

        script.src =
            "https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js";

        document.head.appendChild(script);


        await new Promise((resolve, reject) => {

            script.onload = resolve;

            script.onerror = () => {

                reject(
                    new Error("Unable to load FFmpeg.")
                );

            };

        });

    }


    // Create FFmpeg instance.
    const ffmpeg = FFmpeg.createFFmpeg({

        log: false,

        // Load the single-threaded FFmpeg core.
        corePath:
            "https://unpkg.com/@ffmpeg/core-st@0.11.1/dist/ffmpeg-core.js",

        // IMPORTANT:
        // core-st uses "main" instead of "proxy_main".
        mainName: "main"

    });


    // Track conversion progress.
    ffmpeg.setProgress(({ ratio }) => {

        if (Number.isFinite(ratio)) {

            status.textContent =
                `MP4 Conversion: ${Math.floor(ratio * 100)}%`;

        }

    });


    // Initialize FFmpeg.
    await ffmpeg.load();


    ffmpegInstance = ffmpeg;

    return ffmpeg;

}


// =====================================================
// 13. MP4 CONVERSION
// =====================================================

async function exportMP4() {

    // First record the ASCII animation.
    status.textContent =
        "Recording ASCII animation...";


    const webmBlob = await exportWebM();


    // Load FFmpeg.
    status.textContent =
        "Loading MP4 converter...";


    const ffmpeg = await loadFFmpeg();


    // Convert WebM Blob into bytes.
    const inputData = new Uint8Array(
        await webmBlob.arrayBuffer()
    );


    // Write input file.
    ffmpeg.FS(
        "writeFile",
        "input.webm",
        inputData
    );


    status.textContent =
        "Converting WebM to MP4...";


    // Perform MP4 conversion.
    await ffmpeg.run(

        "-i",
        "input.webm",

        "-c:v",
        "libx264",

        "-crf",
        "18",

        "-preset",
        "ultrafast",

        "-c:a",
        "aac",

        "-pix_fmt",
        "yuv420p",

        "-movflags",
        "+faststart",

        "output.mp4"

    );


    // Read converted MP4.
    const data = ffmpeg.FS(
        "readFile",
        "output.mp4"
    );


    // Remove temporary files.
    try {

        ffmpeg.FS("unlink", "input.webm");

        ffmpeg.FS("unlink", "output.mp4");

    }

    catch (error) {

        console.warn("Temporary file cleanup:", error);

    }


    // Return MP4 Blob.
    return new Blob(
        [data],
        { type: "video/mp4" }
    );

}


// =====================================================
// 14. GIF EXPORT
// =====================================================

async function exportGIF() {

    // Restrict GIF downloads above 60 seconds.
    if (mediaDuration > 60) {

        throw new Error(
            "GIF download is unavailable for files longer than 1 minute."
        );

    }


    status.textContent =
        "Loading GIF encoder...";


    // Import GIF encoder.
    const {
        GIFEncoder,
        quantize,
        applyPalette
    } = await import(
        "https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm"
    );


    const encoder = GIFEncoder();

    // GIF players slow down anything faster than 50 FPS.
    const frameRate = Math.min(Number(fps.value), 50);

    const delay = Math.round(1000 / frameRate);


    const totalFrames = Math.ceil(
        mediaDuration * frameRate
    );


    manualRender = true;

    try {

        if (mediaType === "video") {
            video.pause();
        }


        // Capture individual ASCII frames.
        for (let frame = 0; frame < totalFrames; frame++) {

            const time = frame / frameRate;


            // Jump to the exact moment of this frame.
            if (mediaType === "video") {
                await seekVideo(time);
            }
            else {
                showGIFFrame(time);
            }

            renderASCII();


            const imageData = exportCtx.getImageData(
                0,
                0,
                exportCanvas.width,
                exportCanvas.height
            );


            // Generate color palette.
            const palette = quantize(
                imageData.data,
                256
            );


            // Convert pixels to indexed colors.
            const indexed = applyPalette(
                imageData.data,
                palette
            );


            // Write GIF frame.
            encoder.writeFrame(
                indexed,
                imageData.width,
                imageData.height,
                { palette, delay, repeat: 0 }
            );


            // Update progress.
            status.textContent =
                `Creating GIF: ${frame + 1}/${totalFrames}`;


            // Let the page update.
            await wait(0);

        }

    }

    finally {

        manualRender = false;

        // Restore video preview.
        if (mediaType === "video") {
            video.currentTime = 0;
            video.play().catch(console.error);
        }

    }


    // Finish GIF.
    encoder.finish();


    return new Blob(

        [encoder.bytes()],

        { type: "image/gif" }

    );

}


// =====================================================
// 15. DOWNLOAD HELPER
// =====================================================

function downloadFile(blob, filename) {

    if (!blob || !blob.size) {

        throw new Error(
            "The generated file is empty."
        );

    }


    // Create temporary download URL.
    const url = URL.createObjectURL(blob);


    // Create download link.
    const link = document.createElement("a");

    link.href = url;

    link.download = filename;


    document.body.appendChild(link);


    // Trigger download.
    link.click();


    link.remove();


    // Release memory later.
    setTimeout(() => {

        URL.revokeObjectURL(url);

    }, 60000);

}


// =====================================================
// 16. DOWNLOAD BUTTON
// =====================================================

download.addEventListener("click", async function() {

    // Prevent multiple simultaneous downloads.
    if (isDownloading) return;


    // Check uploaded media.
    if (!media) {

        alert(
            "Please upload a video or GIF first."
        );

        return;

    }


    const selectedFormat = format.value;


    // Check GIF duration.
    if (
        selectedFormat === "gif" &&
        mediaDuration > 60
    ) {

        alert(
            "GIF download is unavailable for files longer than 1 minute."
        );

        return;

    }


    isDownloading = true;

    download.disabled = true;

    download.textContent = "Preparing Download...";


    try {

        let blob;

        let filename;


        // ---------------------------------------------
        // WEBM DOWNLOAD
        // ---------------------------------------------

        if (selectedFormat === "webm") {

            status.textContent =
                "Creating WebM video...";

            blob = await exportWebM();

            filename = "ASCII-Studio.webm";

        }


        // ---------------------------------------------
        // MP4 DOWNLOAD
        // ---------------------------------------------

        else if (selectedFormat === "mp4") {

            blob = await exportMP4();

            filename = "ASCII-Studio.mp4";

        }


        // ---------------------------------------------
        // GIF DOWNLOAD
        // ---------------------------------------------

        else if (selectedFormat === "gif") {

            blob = await exportGIF();

            filename = "ASCII-Studio.gif";

        }


        else {

            throw new Error(
                "Unsupported download format."
            );

        }


        // Trigger browser download.
        status.textContent =
            "Starting download...";


        downloadFile(blob, filename);


        status.textContent =
            "Download completed successfully!";

    }


    catch (error) {

        console.error(
            "Download error:",
            error
        );


        status.textContent =
            "Download failed: " + error.message;


        alert(
            "Download failed: " + error.message
        );

    }


    finally {

        // Restore download button.
        isDownloading = false;

        download.disabled = false;

        download.textContent =
            "Download ASCII Video";

    }

});


// =====================================================
// 17. SLIDERS AND AUDIO BUTTON
// =====================================================

function updateLabels() {

    resolutionValue.textContent = resolution.value;

    fpsValue.textContent = `${fps.value} FPS`;

}

resolution.addEventListener("input", updateLabels);
fps.addEventListener("input", updateLabels);


function setAudioButton(isOn) {

    audioToggle.classList.toggle("is-on", isOn);
    audioToggle.setAttribute("aria-pressed", String(isOn));
    audioToggleText.textContent = isOn ? "SOUND ON" : "MUTED";

}

audioToggle.addEventListener("click", () => {

    if (isDownloading) return;

    video.muted = !video.muted;

    setAudioButton(!video.muted);

});


// =====================================================
// 18. INITIALIZATION
// =====================================================

updateLabels();

updateFormatOptions();

status.textContent =
    "Upload a video or GIF to get started.";

// =====================================================
// 19. ANIMATED LOGO HEADING
// =====================================================

function animateLogo() {

    const logo = document.querySelector(".logo");
    const name = logo.querySelector(".logo-icon + span");

    // Wrap each letter. The real letter keeps its width,
    // so nothing shifts while symbols flicker over it.
    const letters = [];

    [name, name.querySelector(".logo-light")].forEach(element => {

        [...element.childNodes]
            .filter(node => node.nodeType === Node.TEXT_NODE)
            .forEach(node => {

                const spans = [...node.textContent.trim()].map(letter => {

                    const span = document.createElement("span");
                    span.className = "logo-letter";
                    span.textContent = letter;
                    letters.push(span);
                    return span;

                });

                node.replaceWith(...spans);

            });

    });


    // Narrow symbols, so they do not overlap.
    const symbols = "*+=-:;!|/";

    let timer = null;

    function scramble() {

        clearInterval(timer);

        let step = 0;

        timer = setInterval(() => {

            letters.forEach((span, i) => {

                // Letters settle one by one, left to right.
                if (step > i * 2 + 4) {
                    delete span.dataset.symbol;
                }
                else {
                    span.dataset.symbol = symbols[
                        Math.floor(Math.random() * symbols.length)
                    ];
                }

            });

            if (++step > letters.length * 2 + 4) {
                clearInterval(timer);
            }

        }, 60);

    }


    // Skip for people who turn motion off on their device.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    scramble();
    setInterval(scramble, 4000);
    logo.addEventListener("mouseenter", scramble);

}

animateLogo();