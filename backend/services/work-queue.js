export class WorkQueue {
  constructor({concurrency=1,maxPending=4,waitMs=10000}={}){this.concurrency=concurrency;this.maxPending=maxPending;this.waitMs=waitMs;this.active=0;this.pending=[];}
  async run(fn){
    if(this.active>=this.concurrency){
      if(this.pending.length>=this.maxPending)throw Object.assign(new Error('Одоогоор ачаалал их байна. Түр хүлээгээд дахин оролдоорой.'),{status:429});
      await new Promise((resolve,reject)=>{
        const entry={resolve:()=>{clearTimeout(entry.timer);resolve();},reject};
        entry.timer=setTimeout(()=>{this.pending=this.pending.filter(item=>item!==entry);reject(Object.assign(new Error('Хүлээлгийн хугацаа хэтэрлээ. Дахин оролдоорой.'),{status:429}));},this.waitMs);
        this.pending.push(entry);
      });
    }else this.active++;
    try{return await fn();}finally{const next=this.pending.shift();if(next)next.resolve();else this.active--;}
  }
  stats(){return {active:this.active,pending:this.pending.length,concurrency:this.concurrency};}
}
