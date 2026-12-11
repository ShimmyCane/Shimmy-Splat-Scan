# Sources

Found by search on 2026-12-11. Most were read from search snippets and App Store listings, not full pages. "Verified" below means the snippet itself stated the point. Recheck anything before relying on it.

## Apps and vendor pages

- Polycam: [App Store listing (DE)](https://apps.apple.com/DE/app/id1532482376). [Polycam blog: LiDAR vs photogrammetry](https://poly.cam/blog/lidar-vs-photogrammetry-which-3d-scanning-method-is-right-for-you). Snippet: Object Mode and AI spatial capture on iPhone 13 or newer; LiDAR needed for floor plans.
- Scaniverse (Niantic Spatial): [App Store listing](https://apps.apple.com/us/app/id1541433223). [Niantic: Scaniverse 4](https://nianticlabs.com/news/scaniverse4). [Scaniverse support](https://scaniverse.com/support). [80.lv article on on-phone splats](https://80.lv/articles/capture-photorealistic-3d-scenes-on-your-phone-with-gaussian-splatting). Snippet: on-device splats, walk-around advice, splats need iPhone 12 or newer, iOS 16.6 or later.
- Luma 3D Capture: [App Store listing (US)](https://apps.apple.com/us/app/id1615849914). Snippet: camera-only, iPhone 11 or newer, iOS 16 or later; reviews mention crashes and slow processing.
- KIRI Engine: [App Store listing](https://apps.apple.com/app/id1577127142). [80.lv: 3DGS editing on smartphones](https://80.lv/articles/kiri-engine-introduces-3d-gaussian-splatting-editing-on-smartphones). Snippet: 3DGS from a short video; reposition, rotate and scale before export.
- Splatcam: [App Store listing](https://apps.apple.com/app/id6759800588). Snippet: LiDAR capture; export is a zip with `transforms.json`, PLY point cloud and images; needs iPhone 12 Pro or later; training on a CUDA PC.
- SplatKing: [App Store listing](https://apps.apple.com/app/id6759175085). [Radiance Fields: SplatKing 1.0.2 release notes](https://radiancefields.com/splatking-1.0.2-native-colmap-export-from-lidar-a-redesigned-capture-interface-and-expanded-manual-controls). Snippet: LiDAR captures export a COLMAP model.
- Voxelio and Lumina 3D: [Voxelio listing](https://apps.apple.com/app/id6764829442), [Lumina 3D listing](https://apps.apple.com/app/id6767272286). Snippet only: similar Gaussian splat dataset capture using LiDAR.
- Matterport: [compatible mobile devices](https://matterport.com/compatible-mobile-devices). [Matterport: iPhone capture](https://matterport.com/en-gb/updates/matterport-brings-3d-capture-iphone). [Pro photographer comparison](https://matterport.com/en-gb/blog/pro-photographer-john-mcbay-shares-his-iphone-capture-experiences-and-compares-them-matterport). Snippet: camera-only scanning works, LiDAR preferred; simple and complete scans; mirrors and windows marked after scanning; reviewer reports a subscription is needed before processing.
- Apple RoomPlan: [Introducing RoomPlan](https://developer.apple.com/augmented-reality/roomplan). [RoomPlan documentation](https://developer.apple.com/documentation/roomplan.md). [Developer forum thread on export](https://developer.apple.com/forums/thread/831648). Snippet: USDZ export, one-way; the LiDAR requirement was not in the snippets, so verify in the docs.
- Splat3D Swift SDK: [Radiance Fields: Splat3D SDK](https://radiancefields.com/splat3d-ships-a-swift-sdk-for-its-gaussian-splatting-api). Snippet: records ARKit poses and sends them to a hosted API, MIT licence.
- Apple Spatial Capture (Flutter plugin): [pub.dev](https://pub.dev/documentation/apple_spatial_capture/latest/). Snippet: splat dataset capture on iOS 14 or later.
- NeRFCapture: [App Store listing](https://apps.apple.com/ca/app/nerfcapture/id6446518379). Snippet: free, ARKit poses, offline save or network stream.
- Record3D and Nerfstudio: [Nerfstudio custom dataset docs](https://docs.nerf.studio/quickstart/custom_dataset.html). Snippet: Record3D capture trains directly from iPhone 12 Pro or later; Polycam poses are globally optimised.
- Dinovi: from `schematic.md` (checked 2026-12-10). Listing claims and output list.
- Postshot (Jawset): [Radiance Fields platform page](https://radiancefields.com/platforms/postshot). [Postshot on Apple silicon](https://radiancefields.com/postshot-comes-to-apple-silicon-macs). [Postshot v1.0](https://radiancefields.com/postshot-launches-v1-0-out-of-beta). Snippet: Windows and Apple silicon Mac; free tier can't export `.ply` (university guide, March 2026). Mostly third-party; check Jawset's site.
- Brush: [GitHub: ArthurBrussee/brush](https://github.com/ArthurBrussee/brush). [Radiance Fields: Brush](https://radiancefields.com/platforms/brush). Snippet: WebGPU (no CUDA); Windows, macOS and Linux; a secondary blog gives Rust 1.88 and a Chrome 134 requirement for the browser version. Check the GitHub README first.

## Notes on quality

- Vendor claims (marked "(vendor)" in `apps.md`) are the maker's own words.
- Third-party blogs (80.lv, radiancefields.com, pyshine.com) were used for some details. These may lag behind the vendor's own changelog.
- Not used, and worth a later read: the Apple RoomPlan WWDC sessions, the Nerfstudio loader source, and the Splat3D SDK repository.
