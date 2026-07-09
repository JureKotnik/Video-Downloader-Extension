// background.js
let detectedVideos = {};

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    const url = details.url;
    
    if (url.includes(".mp4") || url.includes(".m3u8")) {
      if (url.includes(".m3u8") && url.includes("master.m3u8")) {
        // ONLY capture the master playlist to keep the UI clean
        detectedVideos["master_playlist"] = { url: url, type: "m3u8", size: "Master HLS Stream" };
      } else if (url.includes(".mp4") && !url.includes("m3u8")) {
        const contentLengthHeader = details.responseHeaders.find(
          h => h.name.toLowerCase() === 'content-length'
        );
        
        if (contentLengthHeader) {
          const sizeInBytes = parseInt(contentLengthHeader.value, 10);
          const sizeInMB = sizeInBytes / (1024 * 1024);
          
          if (sizeInMB >= 50) {
            detectedVideos[url] = { 
              url: url, 
              type: "mp4", 
              size: `${sizeInMB.toFixed(1)} MB` 
            };
          }
        }
      }
    }
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getDetectedVideos") {
    sendResponse({ videos: Object.values(detectedVideos) });
  }
});