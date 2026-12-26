const get = id => document.getElementById(id);
const labels = { length: "投影长度", width: "表观宽度" };
const fmt = value => {
  const rounded = Number(value.toPrecision(5));
  return Number.isFinite(rounded) ? String(rounded) : String(value);
};

export function measure(kind, points, scale) {
  if (!Object.hasOwn(labels,kind) || points.length < 2 || (kind === "width" && points.length !== 2)) {
    throw new Error("请核对测量点。");
  }
  let px = 0;
  for (let i = 1; i < points.length; i++) {
    const step = Math.hypot(points[i].x - points[i-1].x, points[i].y - points[i-1].y);
    if (!Number.isFinite(step) || step < 1) throw new Error("相邻点至少间隔 1 个原图像素。");
    px += step;
  }
  const chord = Math.hypot(points.at(-1).x-points[0].x, points.at(-1).y-points[0].y);
  const value = px * (scale?.perPixel ?? 1);
  if (!Number.isFinite(value) || value <= 0) throw new Error("换算值超出范围，请检查标定。");
  return {kind, px, value, unit:scale?.unit || "px", chord_px:chord,
    tortuosity:kind === "length" && chord >= 1 ? Math.max(1, px/chord) : null,
    review:kind === "width" && px < 4};
}

export function stats(records) {
  return Object.keys(labels).flatMap(kind => {
    const rows = records.filter(row => row.kind === kind);
    const x = rows.map(row => row.value).sort((a,b) => a-b), n=x.length;
    if (!n) return [];
    const lo = x[(n-1)>>1], hi = x[n>>1];
    return [{kind,n,unit:rows[0].unit, min:x[0],max:x[n-1],median:lo+(hi-lo)/2,
      review:rows.filter(r => r.review).length}];
  });
}

function describe(row) {
  return labels[row.kind] + " " + row.n + " 条 · 中位 " + fmt(row.median) + " " + row.unit +
    " · 范围 " + fmt(row.min) + "–" + fmt(row.max) + (row.review ? " · " + row.review + " 条不足 4 px，需复核" : "");
}

export function evidenceText(rows) {
  if (!rows.length) return "";
  return "\n用户在原图手工点选的独立线条摘要（图中没有叠加标记）：" + stats(rows).map(describe).join("。") +
    "。请单列“人工测量”和“图像观察”，检查分辨率、截断和选点偏差。线条不一定对应不同管，不能推断总体或真实三维尺寸。未标定时仅用 px。";
}

function inspect(image) {
  if (!image) return "";
  // Approximate contrast on a reduced preview, never sent or used to alter the source.
  const ratio = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  const w = canvas.width = Math.max(1, Math.round(image.naturalWidth*ratio));
  const h = canvas.height = Math.max(1, Math.round(image.naturalHeight*ratio));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(image,0,0,w,h);
  const rgba = ctx.getImageData(0,0,w,h)?.data;
  if (!rgba) return "";
  const bins = new Uint32Array(256);
  let count=0;
  for (let i=0;i<rgba.length;i+=4) {
    if (rgba[i+3] < 128) continue;
    bins[Math.round(.2126*rgba[i]+.7152*rgba[i+1]+.0722*rgba[i+2])]++;
    count++;
  }
  if (!count) return "预览缺少不透明区域，请核对原图。";
  function percentile(q) {
    let sum=0;
    return bins.findIndex(n => (sum+=n) >= count*q);
  }
  const lo=percentile(.05), hi=percentile(.95);
  return "预览亮度 P5–P95 为 " + lo + "–" + hi + "（0–255）。" +
    (hi-lo < 24 ? "对比范围较窄，请先核对边界。" : "请避开交叉、遮挡和画面边缘。");
}

export function saveFile(content, type, name) {
  const a=document.createElement("a");
  a.href=URL.createObjectURL(content instanceof Blob ? content : new Blob([content], {type}));
  a.download=name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

export function installMeasurements(viewer, context, sync, changed, feedback) {
  let records=[], draft=[], next=1, cachedImage=null, cachedScale, cachedDraft, dirty=true;
  const rows = () => records.map(({kind,points,id}) => ({id,points,...measure(kind,points,context().scale)}));
  function refresh() {
    dirty = true;
    viewer.updateCursor();
    viewer.draw();
    sync();
  }
  function changeMode(mode) {
    draft = [];
    api.mode = mode;
    refresh();
  }
  function save() {
    if (!api.mode || draft.length < 2 || context().pending || context().busy) return;
    try { measure(api.mode,draft,context().scale); }
    catch (e) { feedback(e.message,true); return; }
    records.push({id:next++,kind:api.mode,points:draft});
    changeMode(null);
    if (get("traceShare").checked) changed();
  }
  function renderRows() {
    const list=get("traceList"), summary=get("traceStats");
    list.textContent = ""; summary.textContent = "";
    const data=rows();
    for (const row of stats(data)) {
      const div=document.createElement("div");
      div.textContent=describe(row);
      summary.append(div);
    }
    for (const row of data) {
      const li=document.createElement("li"), label=document.createElement("span"), remove=document.createElement("button");
      label.textContent="#" + row.id + " " + labels[row.kind] + " · " + fmt(row.value) + " " + row.unit +
        (row.unit !== "px" ? " (" + fmt(row.px) + " px)" : "") +
        (row.tortuosity !== null ? " · 曲折度 " + fmt(row.tortuosity) : "") + (row.review ? " · 复核" : "");
      remove.type="button"; remove.textContent="移除"; remove.setAttribute("aria-label","移除第 " + row.id + " 条量测");
      remove.addEventListener("click", () => {
        if (context().busy || context().pending || api.mode) return;
        const shared = get("traceShare").checked;
        records=records.filter(r=>r.id!==row.id);
        if (!records.length) get("traceShare").checked=false;
        refresh();
        if (shared) changed();
      });
      li.append(label,remove); list.append(li);
    }
  }
  const api = {
    mode:null,
    reset() {
      records=[]; draft=[]; next=1; api.mode=null; dirty=true;
      get("traceShare").checked=false;
      get("tracePanel").open=false;
      viewer.updateCursor(); viewer.draw();
    },
    addPoint(point) {
      const {pending,busy}=context();
      if (!api.mode || pending || busy || draft.length>=100) return;
      if (draft.length && Math.hypot(draft.at(-1).x-point.x,draft.at(-1).y-point.y)<1) {
        get("traceHint").textContent="相邻点至少间隔 1 个原图像素。请重新点选。"; return;
      }
      draft.push({...point});
      if (api.mode==="width" && draft.length===2) save();
      else refresh();
    },
    evidence() { return get("traceShare").checked ? evidenceText(rows()) : ""; },
    update() {
      const {image,scale,pending,busy}=context();
      const mode=api.mode;
      if (image!==cachedImage) {
        cachedImage=image;
        get("traceQuality").textContent=inspect(viewer.image);
      }
      const disabled=busy || !image || pending;
      get("traceCount").textContent=!image ? "导入后可用" : records.length + " 条 · " + (scale ? scale.unit : "仅像素");
      for (const kind of ["length","width"]) {
        const btn=get(kind==="length" ? "traceLength" : "traceWidth");
        btn.disabled=disabled || Boolean(mode && draft.length) || records.length>=60;
        btn.setAttribute("aria-pressed", String(mode===kind));
      }
      get("traceUndo").disabled=disabled || !draft.length;
      get("traceFinish").disabled=disabled || mode!=="length" || draft.length<2;
      get("traceCancel").disabled=busy || !mode;
      get("traceHint").textContent= !image ? "导入图像后，在原图坐标上点选。"
        : pending ? "标定待确认，已暂停量测与导出。"
        : mode==="length" ? "沿可见管段逐点描线，按 Enter 保存，Esc 取消。已点选 " + draft.length + " / 100 点。"
        : mode==="width" ? (draft.length ? "点击另一侧边缘，自动保存。" : "垂直于管轴，依次点选两侧边缘。")
        : records.length>=60 ? "本图已保存 60 条，请先导出。"
        : "点击图像选点，拖动平移，滚轮缩放。" + (scale ? "结果按当前标定换算。" : "未标定时只记像素，应用标定后自动换算。");
      get("traceRecords").hidden=!records.length || pending;
      for (const id of ["traceShare","traceJson","traceCsv","tracePng"]) get(id).disabled=disabled || !!mode;
      if (!pending && (dirty || scale!==cachedScale || pending!==cachedDraft)) {
        renderRows(); dirty=false; cachedScale=scale;
      }
      cachedDraft=pending;
      for (const btn of get("traceList").querySelectorAll("button")) btn.disabled=disabled || !!mode;
    },
    draw(ctx, t, hover, outputScale=1) {
      ctx.save();
      const line=(points,color,id) => {
        if (!points.length) return;
        const p=points.map(a=>({x:t.x+a.x*t.scale,y:t.y+a.y*t.scale}));
        ctx.beginPath();
        p.forEach((a,i)=> i?ctx.lineTo(a.x,a.y):ctx.moveTo(a.x,a.y));
        ctx.strokeStyle="#081322"; ctx.lineWidth=4*outputScale; ctx.stroke();
        ctx.strokeStyle=color; ctx.lineWidth=2*outputScale; ctx.stroke();
        for (const a of [p[0],p.at(-1)]) {
          ctx.beginPath();ctx.arc(a.x,a.y,3*outputScale,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
        }
        if (id) {
          ctx.font="bold "+(13*outputScale)+"px sans-serif"; ctx.lineWidth=3*outputScale;
          ctx.strokeStyle="#071321";ctx.fillStyle=color;
          const x=p[0].x+5*outputScale,y=p[0].y-5*outputScale;
          ctx.strokeText("#"+id,x,y);ctx.fillText("#"+id,x,y);
        }
      };
      for (const row of records) line(row.points,row.kind==="length" ? "#5ffae1" : "#ffbb5d",row.id);
      if (draft.length) line(hover ? [...draft,hover] : draft,"#fff");
      ctx.restore();
    },
  };
  for (const kind of ["length","width"]) {
    get(kind==="length" ? "traceLength" : "traceWidth").addEventListener("click",()=>{
      changeMode(api.mode===kind ? null : kind);
      get("imageCanvas").focus({preventScroll:true}); get("dropZone").scrollIntoView({block:"nearest"});
    });
  }
  get("traceUndo").addEventListener("click",()=>{draft.pop();refresh();});
  get("traceFinish").addEventListener("click",save);
  get("traceCancel").addEventListener("click",()=>changeMode(null));
  get("tracePanel").addEventListener("toggle",()=>{ if (!get("tracePanel").open && api.mode) changeMode(null); });
  get("traceShare").addEventListener("change",changed);
  get("imageCanvas").addEventListener("keydown",event=>{
    if (!api.mode) return;
    if (event.key==="Escape") changeMode(null);
    if (event.key==="Enter") save();
    if (event.key==="Backspace") { event.preventDefault(); draft.pop(); refresh(); }
  });
  get("traceJson").addEventListener("click",()=>{
    const {image,scale,scalePoints}=context();
    saveFile(JSON.stringify({version:1, source:"manual_2d", image:{width:image.width,height:image.height},
      scale,scalePoints, measurements:rows(), summary:stats(rows())},null,2),"application/json","CNT-manual.json");
  });
  get("traceCsv").addEventListener("click",()=>{
    const table=[["id","kind","length_px","chord_px","value","unit","tortuosity","under_4px_width","units_per_px","points_x_y_px"]];
    for (const r of rows()) table.push([r.id,r.kind,r.px,r.chord_px,r.value,r.unit,r.tortuosity,r.review,
      context().scale?.perPixel ?? "", r.points.map(p=>p.x+":"+p.y).join("|")]);
    saveFile("\ufeff"+table.map(r=>r.join(",")).join("\r\n"),"text/csv;charset=utf-8","CNT-manual.csv");
  });
  get("tracePng").addEventListener("click",()=>{
    const {image}=context(), canvas=document.createElement("canvas");
    const scale=Math.min(1,4096/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*scale)); canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext("2d");
    if (!ctx) {feedback("无法生成标注图，请导出 JSON。",true);return;}
    ctx.drawImage(viewer.image,0,0,canvas.width,canvas.height);
    api.draw(ctx,{x:0,y:0,scale},null,Math.max(1,canvas.width/1400));
    canvas.toBlob(blob=>blob ? saveFile(blob,"","CNT-overlay-"+canvas.width+"x"+canvas.height+".png")
      : feedback("标注图导出失败。",true));
  });
  viewer.traces=api;
  return api;
}
