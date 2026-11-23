# ComfyUI workflows, as data

Each `.json` file here is one model Assimilis lists as `comfyui:<id>` when `COMFYUI_BASE_URL` is set. The code that
runs them is `webui/api/comfyui/__init__.py`. Put your own in the folder named by `COMFYUI_WORKFLOWS_DIR` (same
shape; a file with a built-in's `id` replaces it).

## The built-in ones

| id | Makes | From ComfyUI's own template | Model files it asks for (ComfyUI's `models/` folders) |
|---|---|---|---|
| `flux-schnell` | image | `flux_schnell` | `checkpoints/flux1-schnell-fp8.safetensors` |
| `flux-dev` | image | `flux_dev_checkpoint_example` | `diffusion_models/flux1-dev.safetensors`, `text_encoders/clip_l.safetensors`, `text_encoders/t5xxl_fp16.safetensors`, `vae/ae.safetensors` |
| `wan-2.1-t2v` | video | `text_to_video_wan` | `diffusion_models/wan2.1_t2v_1.3B_fp16.safetensors`, `text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors`, `vae/wan_2.1_vae.safetensors` |
| `wan-2.1-i2v` | video, from a picture | `image_to_video_wan` | `diffusion_models/wan2.1_i2v_480p_14B_fp16.safetensors`, the Wan text encoder and VAE above, `clip_vision/clip_vision_h.safetensors` |
| `wan-2.1-camera` | video, from a picture, with a camera move | `video_wan2.1_fun_camera_v1.1_1.3B` | `diffusion_models/wan2.1_fun_camera_v1.1_1.3B_bf16.safetensors`, the Wan text encoder and VAE, `clip_vision/clip_vision_h.safetensors` |
| `wan-2.2-t2v`, `wan-2.2-i2v` | video | `video_wan2_2_5B_ti2v` | `diffusion_models/wan2.2_ti2v_5B_fp16.safetensors`, the Wan text encoder, `vae/wan2.2_vae.safetensors` |
| `ltx-video-t2v` | video | `ltxv_text_to_video` | `checkpoints/ltx-video-2b-v0.9.safetensors`, `text_encoders/t5xxl_fp16.safetensors` |
| `ltx-video-i2v` | video, from a picture | `ltxv_image_to_video` | `checkpoints/ltx-video-2b-v0.9.5.safetensors`, `text_encoders/t5xxl_fp16.safetensors` |

**None of them has been run on a real ComfyUI** (`"tested": false` in each file). What was checked: each graph is
ComfyUI's own template (`Comfy-Org/workflow_templates` at the commit in the file's `source`), and every node's
inputs and outputs were compared with ComfyUI's source at the commit in `nodes_checked_against`. What was not: the
model files, a GPU, and what the picture or video looks like. They use ComfyUI's built-in nodes only, including
`CreateVideo` and `SaveVideo`, which need a recent ComfyUI (2025 or later).

When the box has a model under another file name (an FP8 build, a different text encoder), name it in
`COMFYUI_FILES`, by the slot names in the file's `files`:

    COMFYUI_FILES={"flux-dev": {"model": "flux1-dev-fp8.safetensors", "t5": "t5xxl_fp8_e4m3fn_scaled.safetensors"}}

## What is not here

* **GGUF, SageAttention, TeaCache.** Each needs custom nodes (a GGUF loader, a patch node) that differ from box to
  box, and none could be checked here. Build the workflow in ComfyUI, export it, and add it as your own file.
* **Character swaps.** ComfyUI's own character-replace workflow (Wan 2.2 Animate) needs three custom node packs, a
  reference video and points clicked on the video by hand, so it is not a prompt-in, video-out model. Assimilis can
  send one start picture per run; it does not send a video yet.
* **Camera control** is `wan-2.1-camera` only: nine preset moves and a speed. Free camera paths, and camera control
  for LTX-Video (which uses LoRA files), are not here.

## Adding your own

1. In ComfyUI, build the workflow and make sure it runs there. Use **Workflow, Export (API)**: the API export, not
   the normal save.
2. Wrap it like this and save it as `<id>.json` in `COMFYUI_WORKFLOWS_DIR`:

```json
{
  "id": "my-flux-gguf",
  "label": "Flux dev (GGUF, TeaCache)",
  "kind": "image",
  "inputs": {
    "prompt": [["6", "text"]],
    "negative": [["7", "text"]],
    "seed": [["3", "seed"]],
    "width": [["5", "width"]],
    "height": [["5", "height"]],
    "filename_prefix": [["9", "filename_prefix"]]
  },
  "files": {"model": ["12", "unet_name"]},
  "sizes": {"1:1": [1024, 1024], "16:9": [1344, 768], "9:16": [768, 1344]},
  "workflow": { "...": "the API export, as it is" }
}
```

* `inputs` says where each value goes: pairs of a node's id and the name of its input. Only `prompt` is required.
  `image` is a `LoadImage` node's `image` input: with it, the model starts from a picture. `filename_prefix` is the
  save node's: with it, each run saves under its own name, so two runs never hand back each other's file.
* `sizes` gives the width and height for each shape the model is offered in. The first is the default.
* A video workflow also has `"frames": {"fps": 16, "step": 4, "default": 81, "max": 81}` and a `length` input. The
  frame count is always a multiple of `step`, plus one (4 for Wan, 8 for LTX-Video).
* `files` (optional) names the inputs that are model files, so the status check can say which are missing.
* `options` (optional) are the workflow's own extra settings, each with `at` and either `choices` or `min` and `max`
  (see `wan-2.1-camera.json`). An option may also have a `label` (the studio card shows it; without one the name is
  used, so `camera_speed` reads "Camera speed"), a `default`, and for a number a `step`.
* `about` (optional) is one line the studio card shows under the model's name.

The studio card reads all of this from the server: the shapes in `sizes` (in that order, the first chosen), whole
seconds up to `frames.max` for a video, each option as a list or a number box, and a start-picture row when `inputs`
has `image`. So your own workflow shows its own choices with no change to the page.

A file that is wrong is left out, and `{"op": "comfyui"}` on `/api/world/studio` says which file and why.
