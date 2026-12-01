(function(root){
 'use strict';
 const costs=['purchase','international','duty','importVat','domestic','packaging','ad','returns','other'];
 function number(v,name,max=1e9){if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>max)throw Error(name+' 입력을 확인해주세요.');return v;}
 function calculate(d){
  const price=number(d.price,'판매금액');if(price<=0)throw Error('판매금액은 0보다 커야 합니다.');
  const target=number(d.target,'목표 공헌율',99.9)/100;
  if(d.mode==='affiliate'){
   const rate=number(d.commission,'제휴 수수료율',100)/100,ad=number(d.ad,'광고비'),other=number(d.other,'제작·기타비');
   const revenue=price*rate,totalCost=ad+other,contribution=revenue-totalCost;
   return {mode:'affiliate',transaction:price,revenue,totalCost,contribution,margin:revenue>0?contribution/revenue*100:null,maxAd:revenue*(1-target)-other,maxPurchase:null,minPrice:rate>0?(ad+other)/((1-target)*rate):null,rows:[['광고비',ad],['제작·기타비',other]],note:'거래금액은 제휴 매출이 아닙니다. 승인된 수수료가 수익 기준입니다.'};
  }
  if(d.mode!=='direct')throw Error('판매 방식을 확인해주세요.');
  const rate=number(d.fee,'플랫폼 수수료율',100)/100,feeVat=number(d.feeVat,'수수료 부가세율',100)/100;
  if(!['included','excluded'].includes(d.feeBasis))throw Error('수수료 부가세 기준을 확인해주세요.');
  const effectiveFee=rate*(d.feeBasis==='excluded'?1+feeVat:1),fee=price*effectiveFee;
  const c=Object.fromEntries(costs.map(k=>[k,number(d[k],k)]));
  const fixed=costs.reduce((n,k)=>n+c[k],0),totalCost=fixed+fee,contribution=price-totalCost;
  const maxPurchase=price*(1-target)-fee-(fixed-c.purchase),maxAd=price*(1-target)-fee-(fixed-c.ad);
  const remainingRate=1-effectiveFee-target;
  return {mode:'direct',transaction:price,revenue:price,totalCost,contribution,margin:contribution/price*100,fee,effectiveFee,maxPurchase,maxAd,minPrice:remainingRate>0?fixed/remainingRate:null,rows:[['매입가',c.purchase],['국제운송',c.international],['관세',c.duty],['수입 부가세',c.importVat],['국내배송',c.domestic],['포장',c.packaging],['수수료',fee],['광고',c.ad],['반품 충당',c.returns],['기타',c.other]],note:'수입 부가세를 환급받는다고 가정하지 않은 보수적 현금 공헌액입니다. 세무 신고상 순이익이 아닙니다.'};
 }
 root.MarginCore={calculate};
})(globalThis);
