<?php
declare(strict_types=1);
[$script,$dir,$action,$id]=$argv;
$file=$dir.'/'.$id.'.json';
if($action==='patch') {
    $data=json_decode(file_get_contents($file),true);$target=&$data;
    $path=explode('.',$argv[4]);$last=array_pop($path);
    foreach($path as $key)$target=&$target[$key];
    $target[$last]=json_decode($argv[5],true,512,JSON_THROW_ON_ERROR);
    file_put_contents($file,json_encode($data));exit;
}
if($action==='complete') {
    $session=json_decode(file_get_contents($file),true);
    $request=json_decode(file_get_contents($dir.'/request_'.$id.'.json'),true);
    [$subId,$status,$paid,$trial]=array_slice($argv,4);
    $session['status']='complete';$session['subscription']=$subId;$session['url']=null;
    file_put_contents($file,json_encode($session));
    $sub=['id'=>$subId,'object'=>'subscription','customer'=>$session['customer'],'livemode'=>false,
        'managed_payments'=>['enabled'=>true],'automatic_tax'=>['enabled'=>true,'liability'=>['type'=>'stripe']],
        'status'=>$status,'metadata'=>$request['subscription_data']['metadata'],'trial_start'=>time(),'trial_end'=>(int)$trial ?: null,
        'items'=>['data'=>[['id'=>'si_'.$subId,'quantity'=>1,'price'=>['id'=>$request['line_items'][0]['price']],
            'current_period_end'=>max(time()+2592000,(int)$paid)]],'has_more'=>false]];
    file_put_contents($dir.'/'.$subId.'.json',json_encode($sub));
    if((int)$paid>0) {
        $invoice=['id'=>'in_'.$subId,'object'=>'invoice','livemode'=>false,'status'=>'paid','currency'=>'usd','amount_paid'=>($request['line_items'][0]['price']==='price_Yearly'?9999:999),'customer'=>$session['customer'],
            'parent'=>['subscription_details'=>['subscription'=>$subId]],
            'lines'=>['has_more'=>false,'data'=>[['quantity'=>1,'pricing'=>['price_details'=>['price'=>$request['line_items'][0]['price']]],
                'parent'=>['subscription_item_details'=>['subscription_item'=>'si_'.$subId,'proration'=>false]],'period'=>['end'=>(int)$paid]]]]];
        file_put_contents($dir.'/'.$invoice['id'].'.json',json_encode($invoice));
    }
    exit;
}
throw new RuntimeException('Unknown fixture action');
