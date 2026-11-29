package ru.nighttech.wealth.sms;

import org.json.JSONObject;
import java.net.URL;
import java.io.*;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

final class Wire {
    static final class HttpFailure extends IOException {
        final int status;
        HttpFailure(int status) { super("HTTP " + status); this.status=status; }
    }
    static JSONObject post(String path, String token, JSONObject body) throws Exception {
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://wealth.nighttech.ru/api/v1/director/sms/"+path).openConnection();
        try {
            c.setRequestMethod("POST"); c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000); c.setReadTimeout(15000); c.setDoOutput(true);
            c.setRequestProperty("Content-Type","application/json");
            if(token!=null) c.setRequestProperty("Authorization","Bearer "+token);
            try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}
            int status=c.getResponseCode();
            if(status!=200) throw new HttpFailure(status);
            try(BufferedReader r=new BufferedReader(new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8))){
                return new JSONObject(r.readLine());
            }
        } finally {c.disconnect();}
    }
}
