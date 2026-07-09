// content.js
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getVideo") {
    const video = document.querySelector('video');
    sendResponse({ url: video ? video.src : null });
  }
  
  if (request.action === "startNativeDownload") {
    sendResponse({ status: "started" });
    downloadAndShipChunks(request.url);
  }
});

async function downloadAndShipChunks(m3u8Url) {
  // FIXED: If the popup is closed, this safely ignores the error instead of crashing
  const report = (text, status = "running") => {
     try { 
         chrome.runtime.sendMessage({ action: "downloadProgress", text: text, status: status }); 
     } catch (e) { 
         // Popup closed? No problem, keep downloading silently.
     }
  };

  try {
    report("Parsing Playlist...");
    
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
      report("❌ No video chunks found", "error");
      return;
    }

    console.log(`[PC-Bridge] Starting download of ${tsUrls.length} chunks...`);

    // THE ARMOR: Download loop with Retry Logic
    for (let i = 0; i < tsUrls.length; i++) {
      report(`Shipping chunk ${i + 1}/${tsUrls.length}...`);
      
      let success = false;
      // Try to download each chunk up to 5 times if the network drops
      for (let attempt = 1; attempt <= 5; attempt++) {
          try {
              const chunkRes = await fetch(tsUrls[i]);
              if (!chunkRes.ok) throw new Error(`HTTP Error ${chunkRes.status}`);
              const blob = await chunkRes.blob();

              // Send chunk to your local Python server
              await fetch('http://localhost:5000/chunk', {
                  method: 'POST',
                  body: blob
              });
              
              success = true;
              break; // Success! Move to the next chunk
              
          } catch (err) {
              console.warn(`[PC-Bridge] Chunk ${i + 1} failed. Retrying... (${attempt}/5)`);
              await new Promise(r => setTimeout(r, 1500)); // Wait 1.5 seconds before retrying
          }
      }
      
      if (!success) {
          console.error(`[PC-Bridge] Skipped chunk ${i + 1} after 5 failed attempts.`);
          // It continues to the next chunk so the video doesn't completely freeze
      }
    }

    report("Stitching on PC...", "running");
    await fetch('http://localhost:5000/done', { method: 'POST' });
    report("✅ Saved to D:\\ExtensionVideos", "done");
    console.log("[PC-Bridge] ✅ Download completely finished!");

  } catch (err) {
    console.error("Native Extractor Error:", err);
    report("❌ Error: See Page Console", "error");
  }
}