class GovAgent {
  constructor(){ this.description={displayName:'govAgent',name:'govAgent',group:['transform'],version:1,description:'Govern tool call with govAgent',defaults:{name:'govAgent'},inputs:['main'],outputs:['main'],properties:[
    {displayName:'govAgent URL',name:'url',type:'string',default:'http://localhost:8000/govern',required:true},
    {displayName:'Tool',name:'tool',type:'string',default:'pay_invoice',required:true},
    {displayName:'Arguments JSON',name:'arguments',type:'json',default:'{}'}
  ]};}
  async execute(){
    const items=this.getInputData(); const out=[];
    for(let i=0;i<items.length;i++){
      const url=this.getNodeParameter('url',i), tool=this.getNodeParameter('tool',i);
      let args=this.getNodeParameter('arguments',i); if(typeof args==='string') args=JSON.parse(args||'{}');
      try {
        const res=await this.helpers.httpRequest({method:'POST',url,body:{tool,arguments:args},json:true});
        out.push({json:res,pairedItem:{item:i}});
      } catch (error) {
        if (this.continueOnFail()) { out.push({json:{error:error.message},pairedItem:{item:i}}); }
        else { throw error; }
      }
    }
    return [out];
  }
}
module.exports={GovAgent};
