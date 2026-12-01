/* Offline PDF page import. PDF scripting and font eval are never enabled. */
(function (g) {
    'use strict';
    function paths(list, OPS, viewport, unit, Core) {
        let matrix = [1,0,0,1,0,0], stack = [], pending = [], current = [], start = null, last = null;
        const out = [], pt = (x,y) => { const p=Core.M.apply(Core.M.mul(viewport.transform,matrix),x,y);return {x:p.x*unit,y:(viewport.height-p.y)*unit}; };
        const finish = closed => { if(current.length>1)pending.push({points:current,isClosed:!!closed});current=[]; };
        const move = (x,y) => { finish(false);last={x,y};start=last;current.push(pt(x,y)); };
        const line = (x,y) => {last={x,y};current.push(pt(x,y));};
        const curve = (a,b,c) => { if(!last)return;const p=last;for(let k=1;k<=20;k++){const t=k/20,s=1-t;current.push(pt(s*s*s*p.x+3*s*s*t*a.x+3*s*t*t*b.x+t*t*t*c.x,s*s*s*p.y+3*s*s*t*a.y+3*s*t*t*b.y+t*t*t*c.y));}last=c;};
        const stroke = close => {finish(close);out.push(...pending);pending=[];};
        for(let i=0;i<list.fnArray.length;i++){
            const op=list.fnArray[i],args=list.argsArray[i] || [];
            if(op===OPS.save)stack.push(matrix.slice());
            else if(op===OPS.restore)matrix=stack.pop() || [1,0,0,1,0,0];
            else if(op===OPS.transform)matrix=Core.M.mul(matrix,args);
            else if(op===OPS.constructPath){
                const codes=args[0],a=args[1];let j=0;
                for(const c of codes){
                    if(c===OPS.moveTo)move(a[j++],a[j++]);
                    else if(c===OPS.lineTo)line(a[j++],a[j++]);
                    else if(c===OPS.curveTo)curve({x:a[j++],y:a[j++]},{x:a[j++],y:a[j++]},{x:a[j++],y:a[j++]});
                    else if(c===OPS.curveTo2){const first=last && {...last};curve(first,{x:a[j++],y:a[j++]},{x:a[j++],y:a[j++]});}
                    else if(c===OPS.curveTo3){const first={x:a[j++],y:a[j++]},end={x:a[j++],y:a[j++]};curve(first,end,end);}
                    else if(c===OPS.rectangle){const x=a[j++],y=a[j++],w=a[j++],h=a[j++];move(x,y);line(x+w,y);line(x+w,y+h);line(x,y+h);finish(true);last={x,y};}
                    else if(c===OPS.closePath){finish(true);last=start;}
                }
            }
            else if([OPS.stroke,OPS.fillStroke,OPS.eoFillStroke].includes(op))stroke(false);
            else if([OPS.closeStroke,OPS.closeFillStroke,OPS.closeEOFillStroke].includes(op))stroke(true);
            else if([OPS.endPath,OPS.fill,OPS.eoFill].includes(op)){pending=[];current=[];}
            if(out.length>200000)throw new Error('PDF has too many vector paths. Import this page as an image instead.');
        }
        return out;
    }
    async function open(app) {
        const file=await ProjectUI.pick('.pdf,application/pdf');if(!file)return;
        if(file.size>100*1024*1024)throw new Error('Choose a PDF below 100 MB');
        if(!await app.confirmDiscard())return;
        let task,pdf;
        try {
            UI.loading(true,'Opening PDF…');
            const lib=await import('../lib/pdfjs/pdf.mjs');lib.GlobalWorkerOptions.workerSrc='lib/pdfjs/pdf.worker.mjs';
            task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableScripting:false,cMapUrl:'lib/pdfjs/cmaps/',cMapPacked:true,standardFontDataUrl:'lib/pdfjs/standard_fonts/'});
            task.onPassword=async(update,reason)=>{const password=await UI.prompt(reason===2?'Incorrect PDF password':'PDF password','Password','','password');if(password===null)task.destroy();else update(password);};
            pdf=await task.promise;UI.loading(false);
            const r=await UI.form({title:'Import PDF drawing',message:pdf.numPages+' pages. Curves are approximated for snapping; clipping and filled geometry are preserved in the page image, not in extracted paths.',fields:[{key:'page',label:'Page number',type:'number',value:1,min:1},{key:'scale',label:'Printed drawing scale (100 means 1:100)',type:'number',value:100,min:0.001},{key:'vectors',label:'Extract stroked vectors for snapping',type:'checkbox',value:true,checkLabel:'Add editable paths over the page image'}]});if(!r)return;
            if(!Number.isInteger(+r.page)||r.page<1||r.page>pdf.numPages)throw new Error('Choose a page from 1 to '+pdf.numPages);
            ProjectCore.num(r.scale,'drawing scale',1e6);if(!(r.scale>0))throw new Error('Scale must be greater than zero');
            UI.loading(true,'Rendering PDF page…');
            const page=await pdf.getPage(+r.page), viewport=page.getViewport({scale:1}), unit=25.4/72*r.scale;
            const renderScale=Math.min(2,3000/Math.max(viewport.width,viewport.height)), renderView=page.getViewport({scale:renderScale}),canvas=document.createElement('canvas');canvas.width=Math.ceil(renderView.width);canvas.height=Math.ceil(renderView.height);
            await page.render({canvasContext:canvas.getContext('2d'),viewport:renderView}).promise;
            const d=CadCore.emptyDrawing(),w=viewport.width*unit,h=viewport.height*unit;
            d.header.insunits=4;d.layers.PDF_PAGE={name:'PDF_PAGE',color:'#FFFFFF',locked:true,visible:true};d.layers.PDF_VECTORS={name:'PDF_VECTORS',color:'#808080',visible:true};
            d.entities.push({id:CadCore.newId(),type:'IMAGE',layer:'PDF_PAGE',file:file.name,embed:canvas.toDataURL('image/png'),pts:[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}]});
            let n=0;
            if(r.vectors){
                const list=await page.getOperatorList();
                for(const path of paths(list,lib.OPS,viewport,unit,CadCore))d.entities.push({id:CadCore.newId(),type:'LWPOLYLINE',layer:'PDF_VECTORS',points:path.points,isClosed:path.isClosed});
                n=d.entities.length-1;
                const text=await page.getTextContent();
                d.layers.PDF_TEXT={name:'PDF_TEXT',color:'#808080',visible:false};
                for(const item of text.items){
                    if(!item.str || !item.transform)continue;
                    const m=CadCore.M.mul(viewport.transform,item.transform);
                    d.entities.push({id:CadCore.newId(),type:'TEXT',layer:'PDF_TEXT',text:item.str,x:m[4]*unit,y:(viewport.height-m[5])*unit,height:Math.hypot(m[2],m[3])*unit,rotation:Math.atan2(-m[1],m[0])*180/Math.PI});
                }
            }
            d.pdf={name:file.name,page:+r.page,scale:r.scale,vectors:n,imported:new Date().toISOString(),textLayer:'PDF_TEXT'};
            await ProjectUI.saveCurrent();app.load(d,file.name.replace(/\.pdf$/i,'')+' — page '+r.page+'.dxf','dxf');
            if(ProjectUI.project)await ProjectUI.attach();
            UI.loading(false);
            UI.toast('PDF imported: '+n+' snap paths. Verify a known dimension; use Measure → Calibrate if needed.',null,7000);
        } catch(e){ProjectUI.error(e);} finally{UI.loading(false);if(pdf)await pdf.destroy();else if(task)await task.destroy();}
    }
    const api={open,paths};if(typeof module!=='undefined')module.exports=api;else g.PdfImport=api;
})(typeof window==='undefined'?globalThis:window);
