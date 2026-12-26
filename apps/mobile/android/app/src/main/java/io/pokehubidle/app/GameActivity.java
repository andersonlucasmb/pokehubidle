package io.pokehubidle.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import org.json.JSONObject;

/**
 * "Ver o jogo": a tela oficial do PokeIdle de uma conta. Enquanto ela está aberta, a conexão leve
 * dessa conta fica pausada (o jogo só aceita uma conexão por conta). Ao voltar, devolve a sessão
 * mais nova (o jogo pode ter renovado) e tira a sessão desta tela.
 */
public class GameActivity extends AppCompatActivity {
    // 2.2: a tela abre no modo de economia do próprio jogo (Configurações > Desempenho): ULTRA (só a caixa com os
    // números, a cada 10 s) ou Economia (sem cena). "jogo" deixa como o jogo estava.
    static String chavesDoModo(String modo) {
        if ("economia".equals(modo)) return "localStorage.setItem('cfg-ultra','0');localStorage.setItem('cfg-economia','1');";
        if ("jogo".equals(modo)) return "";
        return "localStorage.setItem('cfg-ultra','1');localStorage.setItem('cfg-economia','0');";
    }


    private static final String ORIGEM = "https://pokeidle.io";
    private static final String LER_SESSAO =
        "(function(){try{if(location.origin!=='https://pokeidle.io')return null;" +
        "var s=JSON.parse(localStorage.getItem('sessao')||'null');" +
        "return s&&s.token?{token:s.token,nick:s.nick||''}:null;}catch(e){return null;}})()";

    private WebView web;
    private boolean jogoAberto = false;
    private boolean saindo = false;
    private boolean lendo = false;
    private String contaDaTela = "";
    private static final long ESPERA_AO_SAIR_MS = 5_000;
    private boolean podeVincular = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LimparSessao.cancelar();
        Intent i = getIntent();
        final String nick = i.getStringExtra("nick");
        final String token = i.getStringExtra("token");
        final String dispositivo = i.getStringExtra("dispositivo");
        final String modo = i.getStringExtra("modo");
        podeVincular = i.getBooleanExtra("podeVincular", false);
        contaDaTela = nick != null ? nick : "";
        final String nome = nick != null ? nick : "PokeIdle";
        setTitle(nome);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                if (!LimparSessao.podeAbrir(req)) return true;
                String url = req.getUrl().toString();
                // O bônus das lives vale só para a conta principal: as outras não abrem o vínculo da Twitch/Kick.
                boolean vinculo = url.startsWith("https://id.twitch.tv/oauth2") || url.startsWith("https://id.kick.com/oauth");
                if (vinculo && !podeVincular) {
                    Toast.makeText(GameActivity.this, "Vincular Twitch/Kick só na conta principal", Toast.LENGTH_LONG).show();
                    return true;
                }
                return false;
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap icone) {
                // Fora do site do jogo, o título mostra o endereço: dá para conferir antes de digitar.
                boolean noJogo = url != null && url.startsWith(ORIGEM + "/");
                setTitle(noJogo ? nome : LimparSessao.titulo(nome, url));
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (saindo) {
                    if (url != null && url.startsWith(ORIGEM + "/")) lerEFechar();
                    return;
                }
                if (jogoAberto) return;
                if (url != null && url.startsWith(ORIGEM + "/terms")) {
                    jogoAberto = true;
                    LimparSessao.marcar(GameActivity.this, true);
                    String js = "localStorage.setItem('sessao'," + JSONObject.quote(sessaoJson(nick, token)) + ");" +
                        "localStorage.setItem('id-dispositivo'," + JSONObject.quote(dispositivo != null ? dispositivo : "") + ");" +
                        chavesDoModo(modo) + "true";
                    v.evaluateJavascript(js, r -> v.loadUrl(ORIGEM + "/app"));
                }
            }
        });
        setContentView(web);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                sair();
            }
        });
        // Página leve do mesmo site só para gravar a sessão; depois abre o jogo.
        web.loadUrl(ORIGEM + "/terms");
    }

    private static String sessaoJson(String nick, String token) {
        try {
            JSONObject o = new JSONObject();
            o.put("nick", nick);
            o.put("token", token);
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private void sair() {
        if (saindo) return;
        saindo = true;
        if (web == null) {
            finish();
            return;
        }
        // Em outro site (a tela de vincular a Twitch, por exemplo), volta ao do jogo: a sessão só sai de lá.
        String url = web.getUrl();
        if (url != null && url.startsWith(ORIGEM + "/")) {
            lerEFechar();
        } else {
            web.loadUrl(ORIGEM + "/terms");
            web.postDelayed(this::lerEFechar, ESPERA_AO_SAIR_MS); // sem rede: fecha assim mesmo e limpa na próxima abertura
        }
    }

    private void lerEFechar() {
        if (web == null || lendo) return;
        lendo = true;
        web.evaluateJavascript(LER_SESSAO, valor -> {
            String token = null;
            if (valor != null && valor.startsWith("{")) {
                try {
                    JSONObject o = new JSONObject(valor);
                    // Você entrou com outra conta nesta tela: a sessão dela não é desta.
                    if (o.optString("nick", "").equalsIgnoreCase(contaDaTela)) token = o.optString("token", null);
                } catch (Exception ignorado) {
                    token = null;
                }
            }
            final String novo = token;
            if (web == null) return;
            web.evaluateJavascript(LimparSessao.TIRAR, r -> {
                if ("\"ok\"".equals(r)) LimparSessao.marcar(this, false);
                Intent res = new Intent();
                if (novo != null && !novo.isEmpty()) res.putExtra("token", novo);
                setResult(RESULT_OK, res);
                finish();
            });
        });
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.stopLoading();
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
