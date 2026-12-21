package az.daimi.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.bouncycastle.jce.ECNamedCurveTable;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.jce.spec.ECPublicKeySpec;
import org.springframework.stereotype.Service;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;

@Service
public class PushBroadcastFunctions {
    private final SupabaseClient db;private final DaimiProperties properties;private final ObjectMapper json;
    public PushBroadcastFunctions(SupabaseClient db,DaimiProperties properties,ObjectMapper json){this.db=db;this.properties=properties;this.json=json;if(Security.getProvider(BouncyCastleProvider.PROVIDER_NAME)==null)Security.addProvider(new BouncyCastleProvider());}
    public FunctionService.Result send(Map<String,Object>b){
        String slug=s(b.get("slug")).trim().toLowerCase(Locale.ROOT),code=s(b.getOrDefault("accessCode",b.getOrDefault("adminCode",b.get("admin_code")))).trim(),title=s(b.get("title")).trim(),message=s(b.get("message")).trim();
        List<String> ids=b.get("customer_ids") instanceof List<?> list?list.stream().filter(String.class::isInstance).map(String.class::cast).filter(this::uuid).distinct().toList():List.of();if(!slug(slug)||code.isBlank()||code.length()>256||title.isBlank()||title.length()>120||message.isBlank()||message.length()>500||ids.isEmpty()||ids.size()>500||!(b.get("customer_ids") instanceof List<?> original)||ids.size()!=original.size())return response(400,Map.of("error","Restoran, admin kodu, müştəri seçimi, 120 simvoldan qısa başlıq və 500 simvoldan qısa mesaj tələb olunur."));
        if(!validVapid())return response(503,Map.of("error","Mesaj göndərmək üçün bildiriş xidməti qurulmayıb.","code","PUSH_NOT_CONFIGURED"));
        try{
            var restaurants=db.rows("restaurants?slug=eq."+q(slug)+"&is_active=eq.true&select=id,parent_restaurant_id,slug,name,admin_code&limit=1");if(restaurants.isEmpty()||!constant(s(restaurants.getFirst().get("admin_code")).trim(),code))return response(401,Map.of("error","Admin kodu yanlışdır."));Map<String,Object> restaurant=restaurants.getFirst();String accountId=restaurantOwnerId(restaurant);String in=String.join(",",ids.stream().map(this::q).toList());var cards=db.rows("loyalty_cards?restaurant_id=eq."+q(accountId)+"&visitor_token=in.("+in+")&select=visitor_token&limit=500");Set<String> owned=new HashSet<>();cards.forEach(c->owned.add(s(c.get("visitor_token"))));if(owned.size()!=ids.size())return response(400,Map.of("error","Seçilmiş müştərilər bu restorana aid deyil."));
            List<Map<String,Object>> subscriptions=new ArrayList<>();for(int offset=0;;offset+=500){var page=db.rows("push_subscriptions?restaurant_id=eq."+q(accountId)+"&customer_id=in.("+in+")&select=id,subscription&order=created_at.asc&limit=500&offset="+offset);subscriptions.addAll(page);if(page.size()<500)break;}if(subscriptions.isEmpty())return response(200,Map.of("ok",true,"total",0,"sent",0,"failed",0,"removed",0));
            PushService push=new PushService(properties.getPush().getPublicKey(),properties.getPush().getPrivateKey(),properties.getPush().getSubject());String target="./index.html?slug="+java.net.URLEncoder.encode(s(restaurant.get("slug")),StandardCharsets.UTF_8).replace("+","%20");String payload=json.writeValueAsString(Map.of("title",title,"body",message,"url",target,"tag","daimi-"+s(restaurant.get("slug"))));int sent=0,failed=0;Map<String,Integer> reasons=new TreeMap<>();List<String> expired=new ArrayList<>();
            for(var row:subscriptions){int status=0;try{Map<?,?> sub=(Map<?,?>)row.get("subscription"),keys=(Map<?,?>)sub.get("keys");String endpoint=s(sub.get("endpoint"));byte[] clientKey=Base64.getUrlDecoder().decode(pad(s(keys.get("p256dh")))),auth=Base64.getUrlDecoder().decode(pad(s(keys.get("auth"))));var curve=ECNamedCurveTable.getParameterSpec("secp256r1");var point=curve.getCurve().decodePoint(clientKey);PublicKey user=KeyFactory.getInstance("ECDH","BC").generatePublic(new ECPublicKeySpec(point,curve));Notification notification=new Notification(endpoint,user,auth,payload.getBytes(StandardCharsets.UTF_8),86400);var result=push.send(notification);status=result.getStatusLine().getStatusCode();if(status>=200&&status<300)sent++;else{failed++;reasons.merge(String.valueOf(status),1,Integer::sum);if(status==404||status==410)expired.add(s(row.get("id")));}}catch(Exception e){failed++;reasons.merge(status==0?"network_error":String.valueOf(status),1,Integer::sum);}}
            if(!expired.isEmpty())try{db.request("push_subscriptions?id=in.("+String.join(",",expired.stream().map(this::q).toList())+")&restaurant_id=eq."+q(accountId),"DELETE",null,null);}catch(Exception ignored){}return response(200,Map.of("ok",true,"total",subscriptions.size(),"sent",sent,"failed",failed,"removed",expired.size(),"failureReasons",reasons));
        }catch(SupabaseClient.SupabaseException e){boolean missing=Set.of("42P01","42703","PGRST205").contains(e.code());return response(missing?503:500,Map.of("error",missing?"Bildiriş abunəlikləri üçün push_subscriptions migration-larını tətbiq edin.":"Seçilmiş müştərilərə mesaj göndərmək mümkün olmadı.","code",missing?"PUSH_SCHEMA_MISSING":"SERVER_ERROR"));}catch(Exception e){return response(500,Map.of("error","Seçilmiş müştərilərə mesaj göndərmək mümkün olmadı.","code","SERVER_ERROR"));}
    }
    private boolean validVapid(){var p=properties.getPush();return p.getPublicKey().matches("[A-Za-z0-9_-]{40,100}")&&p.getPrivateKey().matches("[A-Za-z0-9_-]{40,100}")&&!p.getSubject().isBlank();}
    private String pad(String x){return x+"=".repeat((4-x.length()%4)%4);}private String q(Object x){return SupabaseClient.q(x);}private String s(Object x){return x==null?"":String.valueOf(x);}private boolean uuid(String x){return x.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");}private boolean slug(String x){return x.matches("[a-z0-9]+(?:-[a-z0-9]+)*");}private boolean constant(String a,String b){return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8),b.getBytes(StandardCharsets.UTF_8));}
    private String restaurantOwnerId(Map<String,Object> restaurant){String parent=s(restaurant.get("parent_restaurant_id")).trim();return parent.isBlank()?s(restaurant.get("id")).trim():parent;}
    private FunctionService.Result response(int status,Object body){try{return new FunctionService.Result(status,Map.of("Content-Type","application/json; charset=utf-8","Cache-Control","no-store"),json.writeValueAsString(body));}catch(Exception e){return new FunctionService.Result(500,Map.of(),"{}");}}
}
