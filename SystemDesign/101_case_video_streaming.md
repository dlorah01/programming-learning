---
layout: default
title: "Lesson 101 — Case study: video streaming"
---
# Lesson 101 — Case study: video streaming

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 100](100_case_image_processing.md)

**Phase:** 10 (case study) · **Prerequisites:** Lessons 32, 100 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. What is a CDN cache hit ratio?
2. Why put content identity in a file name?
3. Why limit delivery attempts on a queue?

<details markdown="1"><summary>Answers</summary>

1. The share of requests answered at the edge without going to the origin.
2. A new version gets a new name, so long caching is safe.
3. A poison job would otherwise be retried forever.
</details>

## 1. Learning objectives

You will be able to:

- design an upload-to-playback pipeline for video on demand;
- explain segments, manifests and adaptive bitrate;
- estimate storage and delivery;
- protect paid or private content;
- separate on-demand from live.

Design it yourself for 30 minutes first.

## 2. Requirements

**Functional:** upload, process, play on varied devices and networks, resume, control access.

**Non-functional (assumed):** playback starts within 2 seconds; few stalls; a new video available within minutes; global viewers.

**Ask:** on demand, live or both? Which devices? Is content protection required by contract? How long is content kept?

## 3. Estimation (assumptions, not measurements)

- 1,000 hours uploaded a day, three renditions totaling 7.6 Mbit/s → about 3.4 GB per hour of video → 3.4 TB of output a day, plus originals.
- 100,000 concurrent viewers × 3 Mbit/s = **300 Gbit/s** delivery.
- With a 95% byte hit ratio, the origin serves 15 Gbit/s.

Delivery dominates. No single server or region should serve this; a CDN is part of the design.

## 4. Design

```mermaid
flowchart LR
  C[Creator] -- multipart upload --> IN[(Originals)]
  IN --> Q[Queue] --> SPL[Split into chunks] --> TR[Transcode workers<br/>per chunk and rendition] --> PK[Package: segments + manifests] --> OR[(Origin storage)]
  TR --> DB[(Job and video state)]
  V[Viewer] --> API[Playback API: authorize] --> V
  V --> CDN --> OR
  V -- quality events --> AN[(Analytics)]
```

**Why.** Chunks transcode in parallel and a failed one is redone alone. Segments are ordinary files that cache well. **Failure points:** a missing chunk, a corrupt source, a manifest published before its segments, a CDN miss storm on a new release and expired tokens during playback.

Publish order: segments first, manifest last.

### 4.1 Segments and manifests

In [HLS](https://www.rfc-editor.org/rfc/rfc8216), a master playlist lists renditions and each rendition lists short segments. DASH is a related standard. The player switches rendition between segments.

```text
#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
v360/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1280x720
v720/index.m3u8
```

## 5. Implementation lab

Part A uses [FFmpeg](https://ffmpeg.org/ffmpeg-formats.html) on a generated test pattern.

```bash
set -e
ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=1280x720:rate=30 -t 20 -pix_fmt yuv420p source.mp4
for spec in 360:600k 720:2000k; do
  h=${spec%:*}; rate=${spec#*:}; mkdir -p v$h
  start=$(date +%s.%N)
  ffmpeg -loglevel error -y -i source.mp4 -vf scale=-2:$h -c:v libx264 -preset veryfast \
    -b:v $rate -maxrate $rate -bufsize $rate -g 120 -keyint_min 120 -sc_threshold 0 \
    -f hls -hls_time 4 -hls_playlist_type vod -hls_segment_filename "v$h/s%02d.ts" v$h/index.m3u8
  end=$(date +%s.%N)
  echo "${h}p: $(ls v$h/*.ts | wc -l) segments, $(du -cb v$h/*.ts | tail -1 | awk '{printf "%.1f MB", $1/1e6}'), encoded in $(echo "$end - $start" | bc | awk '{printf "%.0f", $1}') s for 20 s of video"
done
echo; head -8 v720/index.m3u8
```

```
360p: 5 segments, 1.6 MB, encoded in 3 s for 20 s of video
720p: 5 segments, 5.3 MB, encoded in 5 s for 20 s of video

#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:4
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:4.000000,
s00.ts
#EXTINF:4.000000,
```

Part B is a simplified player model.

```js
// A player picking a rendition from measured throughput; sizes in Mbit/s
const ladder = [0.6, 2.0];
const network = [5, 5, 1.2, 1.2, 0.9, 5, 5, 5]; // while each 4 s segment downloads
for (const [name, pick] of [['always 720p', () => 2.0],
  ['adaptive', (last) => [...ladder].reverse().find((r) => r <= 0.8 * last) ?? ladder[0]]]) {
  let buffer = 0, stalled = 0, last = 1, chosen = [];
  network.forEach((bw, i) => {
    const rate = pick(last); chosen.push(rate === 2.0 ? 'H' : 'L');
    const seconds = (rate * 4) / bw;
    if (i > 0) { stalled += Math.max(0, seconds - buffer); buffer = Math.max(0, buffer - seconds); }
    buffer += 4; last = bw;
  });
  console.log(name.padEnd(12), chosen.join(' '), `| stalled ${stalled.toFixed(1)} s`);
}
```

```
always 720p  H H H H H H H H | stalled 7.8 s
adaptive     L H H L L L H H | stalled 0.3 s
```

Read them:

- Keyframes every 4 seconds let segments start cleanly and keep renditions aligned.
- Encoding time and size depend on content, settings and hardware. A test pattern is not a real video.
- Adapting cut stalls from 7.8 s to 0.3 s, at lower quality for part of the time. It still stalled, because the estimate reacts after the network changes. Real players also use buffer level.

## 6. Access control

The playback API checks entitlement, then issues a short-lived signed cookie or URL that the CDN verifies for manifests **and** segments. Signed URLs limit sharing but do not stop recording. Contracts may require DRM, which adds license servers and device differences.

## 7. Failure scenario: the premiere

A popular video is released. Edges have nothing cached and many requests reach the origin together. Mitigate with request coalescing, an intermediate shield cache, pre-warming where supported and scaling the playback API, which also sees the spike.

## 8. On demand versus live

| | On demand | Live |
|---|---|---|
| Transcoding | can queue and retry | must keep up with real time |
| Latency | startup time | delay behind the event; shorter segments cost more |
| Manifest | fixed | updated continuously |
| Failure | retry later | redundant ingest and encoders |

## 9. Trade-offs, production and mistakes

| Choice | Gains | Pays |
|---|---|---|
| More renditions | better fit | encoding and storage |
| Transcode on first view | saves for unpopular videos | first viewer waits |
| Better codec | less delivery | more encoding, device support |
| Managed video platform | fast delivery of the feature | price and lock-in |

Measure startup time, stall ratio and errors from real players. Mistakes: serving large files from the app; unaligned keyframes; long caching of live manifests; protecting only the manifest.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Recalculate delivery at 1 million viewers.

**Level 2.** Add a third rendition to both parts of the lab.

**Level 3.** Encode in parallel chunks and verify the joined playlist plays.

**Level 4.** Design a live class for 50,000 viewers with recording and chat.

## 11. System design questions

1. Where do you cut cost first?
2. How do you delete a video that is cached worldwide?
3. When would you buy instead of build?

## 12. Interview preparation

Split upload, processing and delivery. Give the bandwidth number early. Explain adaptive bitrate in two sentences and then handle a failure.

## 13. Key takeaways

- Video is segmented files plus manifests.
- Delivery is the main scale problem.
- Transcoding is parallel, retryable work.
- Buying is often sensible.

## References

- [RFC 8216: HTTP Live Streaming](https://www.rfc-editor.org/rfc/rfc8216)
- [FFmpeg formats documentation](https://ffmpeg.org/ffmpeg-formats.html)
- [Amazon CloudFront: serving private content](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/PrivateContent.html)

**Source types:** HLS is specified in an informational RFC; CDN features are vendor-specific; volumes, hit ratio and targets are assumptions; the encoding was run on synthetic video and the player is a simplified model.

**Next:** Lesson 102 — Case study: ride sharing.
