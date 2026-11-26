import { useEffect, useRef, useState } from 'react';
import { Crosshair, Mic, Square, Trash2, Upload } from 'lucide-react';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { imagePoint, productPrice, type CartItem, type PersonalizationPoint, type Product } from '@/lib/catalog';
import { validateMedia } from '@/lib/product-schema';
import { savePersonalization } from '@/lib/catalog.functions';

export function MarkedPhoto({image,name,point,onPoint}:{image:string;name:string;point:PersonalizationPoint|null;onPoint?:(point:PersonalizationPoint)=>void}) {
  const [failed,setFailed]=useState(false);
  const photo=<><img src={image} alt={name} onError={()=>setFailed(true)} />{point&&<svg className="photo-marker" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><circle className="marker-halo" cx={point.x} cy={point.y} r="3"/><circle className="marker-center" cx={point.x} cy={point.y} r="1"/></svg>}</>;
  if(failed||!image)return <div className="photo-unavailable"><Crosshair/><span>Foto indisponível</span></div>;
  return onPoint ? <Button type="button" variant="ghost" className="markable-photo" aria-label={`Marcar local de personalização em ${name}`} onClick={e=>{const r=e.currentTarget.getBoundingClientRect();onPoint(e.detail===0?{x:50,y:50}:imagePoint(e.clientX,e.clientY,r));}}>{photo}</Button>:<div className="markable-photo readonly-photo">{photo}</div>;
}

export function PersonalizationForm({product,onAdd}:{product:Product;onAdd:(item:CartItem)=>void}) {
  const [point,setPoint]=useState<PersonalizationPoint|null>(null);
  const [instructions,setInstructions]=useState('');const [quantity,setQuantity]=useState(1);
  const [audio,setAudio]=useState<File|null>(null);const [audioUrl,setAudioUrl]=useState('');
  const [recording,setRecording]=useState(false);const [starting,setStarting]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const recorder=useRef<MediaRecorder|null>(null);const stream=useRef<MediaStream|null>(null);const alive=useRef(true);
  const save=useServerFn(savePersonalization);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(t=>t.stop());};},[]);
  useEffect(()=>{if(!audio){setAudioUrl('');return;}const url=URL.createObjectURL(audio);setAudioUrl(url);return()=>URL.revokeObjectURL(url);},[audio]);
  async function startRecording(){
    setError('');setStarting(true);
    try{
      if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined')throw new Error('Este navegador não permite gravar. Você pode anexar um áudio.');
      const media=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!alive.current){media.getTracks().forEach(t=>t.stop());return;}
      stream.current=media;
      const mime=['audio/webm','audio/mp4','audio/ogg'].find(t=>MediaRecorder.isTypeSupported(t));
      const rec=new MediaRecorder(media,mime?{mimeType:mime}:{});recorder.current=rec;const chunks:BlobPart[]=[];
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      rec.onstop=()=>{media.getTracks().forEach(t=>t.stop());if(!alive.current)return;setRecording(false);const file=new File(chunks,'personalizacao-audio',{type:rec.mimeType});try{validateMedia(file,'audio');setAudio(file);}catch(err){setError(err instanceof Error?err.message:'Áudio inválido.');}};
      rec.onerror=()=>{media.getTracks().forEach(t=>t.stop());if(alive.current){setRecording(false);setError('Não foi possível gravar o áudio. Você pode anexar um arquivo.');}};
      rec.start();setRecording(true);
    }catch(err){setError(err instanceof Error&&err.name==='NotAllowedError'?'Microfone bloqueado. Permita o acesso ou anexe um áudio.':err instanceof Error?err.message:'Não foi possível acessar o microfone.');}
    finally{if(alive.current)setStarting(false);}
  }
  async function submit(e:React.FormEvent){
    e.preventDefault();setError('');setBusy(true);
    try{
      if(product.stock!==undefined&&quantity>product.stock)throw new Error(`Só há ${product.stock} unidade(s) disponível(is).`);
      let customizationId:string|undefined;
      if(point||audio){const data=new FormData();data.set('details',JSON.stringify({productId:product.id,instructions,...(point?{point}:{})}));if(audio)data.set('audio',audio);const result=await save({data});customizationId=result.id;}
      onAdd({productId:product.id,quantity,personalization:instructions.trim(),...(point?{point}:{}),...(customizationId?{customizationId,hasAudio:!!audio}:{})});
    }catch(err){setError(err instanceof Error?err.message:'Não foi possível adicionar. Sua personalização foi mantida.');}
    finally{setBusy(false);}
  }
  return <form className="product-form" onSubmit={submit}>
    <div className="personalization-photo-heading"><strong>Local da personalização</strong>{point&&<Button type="button" variant="ghost" size="icon" title="Remover marcação" aria-label="Remover marcação" onClick={()=>setPoint(null)}><Trash2/></Button>}</div>
    <MarkedPhoto image={product.image} name={product.name} point={point} onPoint={setPoint}/>
    <p className="photo-caption">{product.imageNote}</p>
    {point&&<p className="point-summary">Local marcado: {point.x.toFixed(1)}% da esquerda · {point.y.toFixed(1)}% do topo</p>}
    <label>Detalhes da personalização<textarea aria-label="Detalhes da personalização" placeholder="Nome, frase, desenho e detalhes da sua ideia" rows={3} value={instructions} onChange={e=>setInstructions(e.target.value)} maxLength={1500}/></label>
    <div className="audio-panel"><strong>Mensagem de áudio</strong><div className="audio-actions"><Button type="button" variant={recording?'destructive':'outline'} disabled={busy||starting} onClick={()=>recording?recorder.current?.stop():void startRecording()}>{recording?<Square/>:<Mic/>}{recording?'Parar gravação':starting?'Acessando microfone…':'Gravar áudio'}</Button><label className="audio-upload"><Upload/>Anexar áudio<input type="file" aria-label="Anexar áudio" accept="audio/*,.webm" disabled={recording||busy||starting} onChange={e=>{const file=e.target.files?.[0];if(!file)return;try{validateMedia(file,'audio');setAudio(file);setError('');}catch(err){setError(err instanceof Error?err.message:'Áudio inválido.');}e.target.value='';}}/></label></div>{recording&&<p role="status" className="recording-status">Gravação em andamento</p>}{audioUrl&&<div className="audio-preview"><audio controls src={audioUrl} aria-label="Ouvir mensagem de áudio"/><Button type="button" variant="ghost" size="icon" aria-label="Remover áudio" title="Remover áudio" onClick={()=>setAudio(null)}><Trash2/></Button></div>}</div>
    <label>Quantidade<input type="number" aria-label="Quantidade" min={1} max={product.stock ?? 999} required value={quantity} onChange={e=>setQuantity(Math.max(1,Math.min(product.stock ?? 999,Number(e.target.value)||1)))}/></label>
    <p className="cart-disclaimer">A marcação e o áudio serão guardados ao adicionar ao carrinho. Quem receber o link poderá acessá-los. A loja confirma a arte e o valor pelo WhatsApp.</p>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <Button type="submit" size="store" disabled={busy||recording||starting}>{busy?'Guardando personalização…':`Adicionar ao carrinho · ${productPrice(product.price === null ? null:product.price*quantity)}`}</Button>
  </form>;
}