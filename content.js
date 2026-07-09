// content.js
let activeState = {
  isDownloading: false,
  text: "🚀 Native Extract to PC",
  status: "idle",
  title: "Video"
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getVideo") {
    const video = document.querySelector('video');
    sendResponse({ url: video ? video.src : null });
  }
  
  if (request.action === "startNativeDownload") {
    sendResponse({ status: "started" });
    activeState.title = request.title;
    downloadAndShipChunks(request.url);
  }

  // NEW: When the popup opens, it asks for this state to restore the UI
  if (request.action === "getDownloadState") {
    sendResponse(activeState);
  }
});

async function downloadAndShipChunks(m3u8Url) {
  // Update the memory bank every time a chunk finishes
  const report = (text, status = "running") => {
     activeState.text = text;
     activeState.status = status;
     activeState.isDownloading = (status === "running");

     try { 
         chrome.runtime.sendMessage({ action: "downloadProgress", text: text, status: status }); 
     } catch (e) { 
         // Popup closed? Keep downloading silently.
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

    for (let i = 0; i < tsUrls.length; i++) {
      report(`Shipping chunk ${i + 1}/${tsUrls.length}...`);
      
      let success = false;
      for (let attempt = 1; attempt <= 5; attempt++) {
          try {
              const chunkRes = await fetch(tsUrls[i]);
              if (!chunkRes.ok) throw new Error(`HTTP Error ${chunkRes.status}`);
              const blob = await chunkRes.blob();

              await fetch('http://localhost:5000/chunk', {
                  method: 'POST',
                  body: blob
              });
              
              success = true;
              break; 
          } catch (err) {
              await new Promise(r => setTimeout(r, 1500)); 
          }
      }
    }

    report("Stitching on PC...", "running");
    await fetch('http://localhost:5000/done', { 
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: activeState.title })
    });
    report("✅ Saved to D:\\ExtensionVideos", "done");

  } catch (err) {
    report("❌ Error: See Page Console", "error");
  }
}