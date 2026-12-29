package az.daimi.api.ai;

import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/ai/admin")
public class AdminAiController {
    private final AdminAiService service;

    public AdminAiController(AdminAiService service) { this.service=service; }

    @PostMapping("/chat")
    public ResponseEntity<AiChatResponse> chat(@RequestHeader(value="Authorization",required=false) String authorization,
                                               @Valid @RequestBody AiChatRequest request,
                                               HttpServletRequest httpRequest) {
        String[] credentials=AiAuthorization.basicCredentials(authorization)
            .orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Admin sessiyası tələb olunur."));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.chat(credentials[0],credentials[1],request,httpRequest.getRemoteAddr()));
    }
}
