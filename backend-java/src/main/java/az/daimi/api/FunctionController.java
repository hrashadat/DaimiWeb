package az.daimi.api;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import java.util.*;

@RestController
public class FunctionController {
    private final FunctionService functions;
    public FunctionController(FunctionService functions) { this.functions = functions; }

    @RequestMapping({"/api/{name}", "/.netlify/functions/{name}"})
    public ResponseEntity<String> invoke(@PathVariable String name, HttpServletRequest request,
                                         @RequestBody(required = false) String body) {
        Map<String,String> headers = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        Collections.list(request.getHeaderNames()).forEach(k -> headers.put(k, request.getHeader(k)));
        Map<String,String> query = new LinkedHashMap<>();
        request.getParameterMap().forEach((key, values) -> query.put(key, String.join(",", values)));
        FunctionService.Result result = functions.invoke(name, request.getMethod(), headers, query, body, clientIp(request));
        HttpHeaders outputHeaders = new HttpHeaders(); result.headers().forEach(outputHeaders::set);
        return new ResponseEntity<>(result.body(), outputHeaders, HttpStatusCode.valueOf(result.status()));
    }

    private String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("x-forwarded-for");
        if (forwarded != null && !forwarded.isBlank()) {
            String[] values = forwarded.split(",");
            return values[values.length - 1].trim();
        }
        String netlify = request.getHeader("x-nf-client-connection-ip");
        return netlify == null || netlify.isBlank() ? request.getRemoteAddr() : netlify.trim();
    }
}
