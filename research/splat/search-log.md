# Search log and failed pages (2026-12-11)

## Searches (WebSearch, standard mode)

1. "3D Gaussian splatting open source github pipeline COLMAP training viewer"
2. "gaussian splat to mesh extraction github 2DGS TSDF marching cubes"
3. "browser WebGPU gaussian splatting training github open source"
4. "ARKit iPhone gaussian splatting capture app open source poses dataset"
5. "nerfstudio splatfacto gsplat library github transforms.json training"
6. "Gaussian Opacity Fields mesh extraction github SuGaR gaussian splatting mesh"
7. "gaussian splat file formats .spz .ksplat .splat SOG compression web viewer github"
8. "gaussian splatting evaluation PSNR SSIM LPIPS held-out views floaters pruning best practices"

## Pages read through a web-fetch helper

| Page | Result |
|---|---|
| graphdeco-inria/gaussian-splatting | Read in full (two parts) |
| hbb1/2d-gaussian-splatting (+ LICENSE.md) | Read in full |
| autonomousvision/gaussian-opacity-fields (+ LICENSE.md, extract_mesh.py) | Read; `extract_mesh.py` read in full |
| nerfstudio-project/gsplat | README read; `simple_trainer.py` read about 60% |
| pierotofy/OpenSplat | Read in part; the page now shows WebODM |
| mkkellogg/GaussianSplats3D | Read in part |
| ArthurBrussee/brush (earlier session) | README and release page, quoted sections |

## Failed

- `developer.playcanvas.com/user-manual/gaussian-splatting/formats/`: DNS failure (`getaddrinfo ENOTFOUND`). The host is outside the sandbox's allowed network, so it fails every time. Format claims from PlayCanvas are therefore not read. Fix only if the network rules are changed by the owner.

## Leads from search, not verified

- **SuGaR**: searched for its repository; not found in results.
- **SPZ** (nianticlabs/spz) and **SOG** (PlayCanvas blog): size claims from snippets only (SPZ "about 10x smaller"; SOG "roughly 15-20x smaller"). Not read.
- **Frankensplat**: an article on browser-side training from COLMAP output. No repo link or licence found.
- **WebSplatter**: an arXiv paper on WebGPU splat rendering. Code link is an anonymous host.
- **teamchong/splat, jeantimex/splat, Gaussian Splat Lite**: viewers, not trainers. Licences not checked (Gaussian Splat Lite is listed as Apache 2.0 in snippets).
- **Nannigalaxy/video-3d-reconstruction-gsplat**: a video-to-splat pipeline. The README says the code is not for commercial use without permission, despite an MIT label in the listing.
- **GaussForge** (3dgscloud): a C++ converter with a browser viewer. Not read.
- **Sorted Opacity Fields** (follow-up to GOF): faster extraction claimed. Not read.
- **Pruning papers** (TIDI-GS, LMnOP, GaussianPOP, PointSplat): search snippets only; some tables came through garbled and were not used.
- **Held-out protocol beyond 3DGS and gsplat**: not found in the searches.
- **iPhone capture apps** (Splatcam, Gaussian SplatKing, Lumina 3D Light, apple_spatial_capture): App Store listings and one blog post. Vendor claims. No open-source ARKit capture app that exports poses was found.
