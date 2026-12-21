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


// =====================================================
// 2. GLOBAL VARIABLES
// =====================================================

const characters = "@%#*+=-:. ";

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


// =====================================================
// 3. STATUS MESSAGE
// =====================================================

const status = document.createElement("p");

status.style.cssText = `
    margin: 12px auto;
    color: #aaa;
    font: 12px monospace;
    text-align: center;
`;

format.insertAdjacentElement("afterend", status);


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

upload.addEventListener("change", async function(event) {

    const file = event.target.files[0];

    if (!file) return;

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

            media = gif;
            mediaType = "gif";

            // Load the GIF image.
            await new Promise((resolve, reject) => {

                gif.onload = resolve;

                gif.onerror = () => {
                    reject(new Error("Unable to load GIF."));
                };

                gif.src = currentObjectURL;

            });

            // Read the actual GIF duration.
            mediaDuration = await getGIFDuration(file);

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


        // Update available formats.
        updateFormatOptions();

        status.textContent = "Media loaded successfully!";

    }

    catch (error) {

        console.error(error);

        status.textContent = error.message;

        alert(error.message);

    }

});


// =====================================================
// 6. GIF DURATION DETECTION
// =====================================================

async function getGIFDuration(file) {

    // Import GIF parser.
    const {
        parseGIF,
        decompressFrames
    } = await import(
        "https://cdn.jsdelivr.net/npm/gifuct-js@2.1.2/+esm"
    );

    // Read GIF file.
    const buffer = await file.arrayBuffer();

    // Parse GIF structure.
    const parsedGIF = parseGIF(buffer);

    // Extract frames and timing.
    const frames = decompressFrames(parsedGIF, false);

    // GIF frame delays are in milliseconds.
    const totalDuration = frames.reduce(
        (total, frame) => total + (frame.delay || 100),
        0
    );

    return totalDuration / 1000;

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

    if (!media) return;


    // Get source dimensions.
    const sourceWidth = mediaType === "gif"
        ? media.naturalWidth
        : media.videoWidth;

    const sourceHeight = mediaType === "gif"
        ? media.naturalHeight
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


    // Prepare export canvas.
    exportCanvas.width = width * 8;
    exportCanvas.height = height * 10;


    exportCtx.fillStyle = "black";

    exportCtx.fillRect(
        0,
        0,
        exportCanvas.width,
        exportCanvas.height
    );


    exportCtx.font = "bold 8px monospace";

    exportCtx.textBaseline = "top";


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


            // Build HTML preview.
            result +=
                `<span style="color:rgb(${red},${green},${blue})">` +
                `${character === " " ? "&nbsp;" : character}` +
                `</span>`;


            // Draw ASCII into export canvas.
            if (character !== " ") {

                exportCtx.fillStyle =
                    `rgb(${red},${green},${blue})`;

                exportCtx.fillText(
                    character,
                    x * 8,
                    y * 10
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
        mimeType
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

        "-an",

        "-c:v",
        "libx264",

        "-preset",
        "ultrafast",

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

    const frameRate = Number(fps.value);

    const delay = Math.round(1000 / frameRate);


    const totalFrames = Math.ceil(
        mediaDuration * frameRate
    );


    // Prepare frame canvas.
    const frameCanvas = document.createElement("canvas");

    frameCanvas.width = exportCanvas.width;

    frameCanvas.height = exportCanvas.height;

    const frameCtx = frameCanvas.getContext("2d");


    // Reset video if necessary.
    if (mediaType === "video") {

        await resetVideo();

        await video.play();

    }


    // Capture individual ASCII frames.
    for (let frame = 0; frame < totalFrames; frame++) {

        // Wait for next frame.
        await wait(delay);


        // Copy current ASCII frame.
        frameCtx.drawImage(
            exportCanvas,
            0,
            0
        );


        const imageData = frameCtx.getImageData(
            0,
            0,
            frameCanvas.width,
            frameCanvas.height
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

            frameCanvas.width,

            frameCanvas.height,

            {
                palette,

                delay,

                repeat: 0

            }

        );


        // Update progress.
        status.textContent =
            `Creating GIF: ${frame + 1}/${totalFrames}`;

    }


    // Finish GIF.
    encoder.finish();


    // Restore video preview.
    if (mediaType === "video") {

        video.pause();

        video.currentTime = 0;

        video.play().catch(console.error);

    }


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
// 17. INITIALIZATION
// =====================================================

updateFormatOptions();

status.textContent =
    "Upload a video or GIF to get started.";