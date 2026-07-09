// content.js
window.downloadState = {
    text: "Starting...",
    percent: 0,
    status: "idle",
    stats: "", 
    isDownloading: false,
    lastUrl: "",
    lastTitle: ""
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "getProgress") {
        sendResponse(window.downloadState);
    }
    
    if (request.action === "startNativeDownload") {
        window.downloadState.lastUrl = request.url;
        window.downloadState.lastTitle = request.title;
        downloadAndShipChunks(request.url, request.title);
        sendResponse({ status: "started" });
    }
});

const report = (text, percent = 0, status = "running", stats = "") => {
    window.downloadState = { 
        text, percent, status, stats, 
        isDownloading: (status === "running"),
        lastUrl: window.downloadState.lastUrl,
        lastTitle: window.downloadState.lastTitle
    };
    try { 
        chrome.runtime.sendMessage({ action: "downloadProgress", ...window.downloadState }); 
    } catch (e) {} 
};

async function downloadAndShipChunks(m3u8Url, title) {
    try {
        report("Parsing Playlist...", 0, "running");
        
        let res = await fetch(m3u8Url);
        let text = await res.text();
        let lines = text.split('\n');

        let actualPlaylistUrl = m3u8Url;
        if (text.includes("EXT-X-STREAM-INF")) {
            const streamLine = lines.find(line => line.includes(".m3u8"));
            if (streamLine) {
                actualPlaylistUrl = new URL(streamLine.trim(), m3u8Url).href;
                res = await fetch(actualPlaylistUrl);
                text = await res.text();
                lines = text.split('\n');
            }
        }

        const tsUrls = lines
            .filter(line => line.trim() && !line.startsWith('#'))
            .map(line => new URL(line.trim(), actualPlaylistUrl).href);

        if (tsUrls.length === 0) {
            report("❌ No video chunks found", 0, "error");
            return;
        }

        const CONCURRENCY = 5; 
        let hasError = false;
        let totalBytesDownloaded = 0;
        let startTime = Date.now();

        for (let i = 0; i < tsUrls.length; i += CONCURRENCY) {
            if (hasError) break;

            const batchUrls = tsUrls.slice(i, i + CONCURRENCY);
            
            const batchBlobs = await Promise.all(batchUrls.map(async (url) => {
                for (let attempt = 1; attempt <= 3; attempt++) {
                    try {
                        const chunkRes = await fetch(url);
                        if (chunkRes.status === 403 || chunkRes.status === 410) throw new Error("EXPIRED");
                        if (!chunkRes.ok) throw new Error("HTTP_ERROR");
                        return await chunkRes.blob();
                    } catch (err) {
                        if (err.message === "EXPIRED") throw err; 
                        await new Promise(r => setTimeout(r, 1000)); 
                    }
                }
                throw new Error("MAX_RETRIES");
            })).catch(err => {
                hasError = true;
                return null;
            });

            if (hasError || !batchBlobs) {
                report("❌ Network Error or Token Expired.", Math.round((i / tsUrls.length) * 100), "error");
                return; 
            }

            let batchBytes = 0;
            // --- NEW: PC DELIVERY ARMOR ---
            for (let b = 0; b < batchBlobs.length; b++) {
                batchBytes += batchBlobs[b].size;
                
                let pcSuccess = false;
                for (let pcAttempt = 1; pcAttempt <= 3; pcAttempt++) {
                    try {
                        await fetch('http://localhost:5000/chunk', { method: 'POST', body: batchBlobs[b] });
                        pcSuccess = true;
                        break; 
                    } catch (pcErr) {
                        console.warn(`PC Server didn't respond. Retrying... (${pcAttempt}/3)`);
                        await new Promise(r => setTimeout(r, 1000));
                    }
                }
                if (!pcSuccess) throw new Error("PC_SERVER_OFFLINE");
            }
            
            totalBytesDownloaded += batchBytes;
            let elapsedSeconds = (Date.now() - startTime) / 1000;
            let speedMBps = (totalBytesDownloaded / 1024 / 1024) / elapsedSeconds;
            let downloadedMB = (totalBytesDownloaded / 1024 / 1024);
            
            let chunksProcessed = Math.min(i + CONCURRENCY, tsUrls.length);
            let estimatedTotalMB = (downloadedMB / chunksProcessed) * tsUrls.length;
            
            let statsText = `${speedMBps.toFixed(1)} MB/s | ${downloadedMB.toFixed(1)} / ~${estimatedTotalMB.toFixed(0)} MB`;
            let currentPercent = Math.round((chunksProcessed / tsUrls.length) * 100);
            
            report(`Downloading chunks...`, currentPercent, "running", statsText);
        }

        if (!hasError) {
            report("Stitching on PC...", 100, "running", "Almost done!");
            await fetch('http://localhost:5000/done', { 
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: title })
            });
            report("✅ Saved to D:\\ExtensionVideos", 100, "done", "Download Complete");
        }

    } catch (err) {
        console.error("Critical Download Error:", err);
        report("❌ Connection Lost to Server", window.downloadState.percent, "error");
    }
}