'use strict';
const fs=require('fs'),os=require('os'),path=require('path');
const {execFile}=require('child_process');
const {assert,finite,PlatformError}=require('./contracts');
const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','audio/mpeg':'mp3','audio/wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','video/mp4':'mp4','video/webm':'webm'};
const run=(binary,args,signal)=>new Promise((resolve,reject)=>execFile(binary,args,{signal,timeout:90000,maxBuffer:1024*1024},(error,stdout)=>error?reject(new PlatformError('media_render_failed','Local media rendering failed. Check the input files, clip limits and FFmpeg installation.',503)):resolve(stdout)));
function registerMediaTools(runtime) {
  runtime.registry.registerTool({id:'media-compose',name:'Local video assembly and trimming',description:'Assemble one image and narration, or trim an uploaded video. Uses fixed FFmpeg controls; no arbitrary shell commands or external publishing.',capabilities:['video'],binary:'ffmpeg',requiredBinaries:['ffmpeg','ffprobe'],sideEffects:false,
    execute:async({input,tenant,signal})=>{
      const attachments=input.attachments||[];assert(attachments.length>0&&attachments.length<=8,'media_required','Attach an image and audio, or one video.');
      const parts=attachments.map(a=>{const value=runtime.artifacts.read(a.artifactId);assert(value.meta.tenant===tenant,'artifact_scope','Media belongs to another business.',403);assert(extensions[value.meta.mime],'unsupported_media','Use PNG/JPEG/WebP, MP3/WAV/OGG/M4A or MP4/WebM.');return value;});
      const operation=input.operation||'assemble',duration=finite(input.durationSeconds,15,1,60);
      assert(['assemble','trim'].includes(operation),'invalid_operation','Choose assemble or trim.');
      const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eden-media-'));
      try {
        const files=parts.map((p,i)=>{const file=path.join(dir,'input-'+i+'.'+extensions[p.meta.mime]);fs.writeFileSync(file,p.data,{mode:0o600});return {...p.meta,file};});
        let args=['-hide_banner','-loglevel','error','-nostdin','-y'];
        if(operation==='assemble') {
          const image=files.filter(p=>p.mime.startsWith('image/')),audio=files.filter(p=>p.mime.startsWith('audio/'));
          assert(image.length===1&&audio.length===1&&files.length===2,'media_required','Assembly requires exactly one image and one audio file.');
          args.push('-loop','1','-protocol_whitelist','file,pipe','-format_whitelist','png_pipe,jpeg_pipe,webp_pipe,mp3,wav,ogg,mov,matroska,image2','-i',image[0].file,'-protocol_whitelist','file,pipe','-format_whitelist','png_pipe,jpeg_pipe,webp_pipe,mp3,wav,ogg,mov,matroska,image2','-i',audio[0].file,'-map','0:v:0','-map','1:a:0','-t',String(duration),'-shortest');
        } else {
          assert(files.length===1&&files[0].mime.startsWith('video/'),'media_required','Trimming requires one video.');
          const start=finite(input.startSeconds,0,0,3600);
          args.push('-ss',String(start),'-protocol_whitelist','file,pipe','-format_whitelist','png_pipe,jpeg_pipe,webp_pipe,mp3,wav,ogg,mov,matroska,image2','-i',files[0].file,'-t',String(duration),'-map','0:v:0','-map','0:a:0?');
        }
        const output=path.join(dir,'video.mp4');
        args.push('-vf','scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:(ow-iw)/2:(oh-ih)/2,setsar=1','-r','24','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-threads','2','-movflags','+faststart','-fs',String(32*1024*1024),output);
        await run('ffmpeg',args,signal);
        const probe=JSON.parse(await run('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=codec_type,width,height','-of','json',output],signal));
        assert(probe.streams?.some(s=>s.codec_type==='video')&&Number(probe.format?.duration)>0,'invalid_video','Renderer did not produce a playable video.');
        const data=fs.readFileSync(output);assert(data.length<32*1024*1024,'artifact_size','Rendered video reached the output limit. Shorten the clip.');
        return {text:'Video created locally. Preview it before publishing.',data:{operation,durationSeconds:Number(probe.format.duration),streams:probe.streams,requiresHumanMediaReview:true},artifacts:[{name:'video.mp4',mime:'video/mp4',data}],costUsd:0,provider:'local:ffmpeg'};
      } finally {fs.rmSync(dir,{recursive:true,force:true});}
    }
  });
}
module.exports={registerMediaTools};
