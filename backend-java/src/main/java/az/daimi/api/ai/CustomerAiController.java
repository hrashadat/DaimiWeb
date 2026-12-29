package az.daimi.api.ai;

import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/ai/customer")
public class CustomerAiController {
    private final CustomerAiService service;

    public CustomerAiController(CustomerAiService service) { this.service=service; }

    @PostMapping("/session")
    public ResponseEntity<AiSessionResponse> createSession(@RequestHeader(value="Authorization",required=false) String authorization,
                                                           HttpServletRequest request) {
        String[] credentials=AiAuthorization.basicCredentials(authorization)
            .orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Müştəri giriş məlumatları tələb olunur."));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.createSession(credentials[0],credentials[1],request.getRemoteAddr()));
    }

    @PostMapping("/chat")
    public ResponseEntity<AiChatResponse> chat(@RequestHeader(value="Authorization",required=false) String authorization,
                                               @Valid @RequestBody AiChatRequest request,
                                               HttpServletRequest httpRequest) {
        String token=authorization!=null&&authorization.regionMatches(true,0,"Bearer ",0,7)
            ?authorization.substring(7).trim():"";
        if(token.isBlank())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Müştəri sessiyası tələb olunur.");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.chat(token,request,httpRequest.getRemoteAddr()));
    }
}
