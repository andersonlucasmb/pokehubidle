package io.pokehubidle.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.util.UUID;

public class MainActivity extends BridgeActivity {
    static final String EXTRA_VER_JOGO = "verJogoNick";

    static final String EXTRA_CODIGO = "codigo";
    private static String codigoDaVez;

    // Só um aviso deste app abre a tela do jogo: ele leva este código, sorteado na instalação, que outro app não conhece.
    static synchronized String codigo(Context ctx) {
        if (codigoDaVez != null) return codigoDaVez;
        SharedPreferences p = ctx.getSharedPreferences("avisos", Context.MODE_PRIVATE);
        codigoDaVez = p.getString("codigo", null);
        if (codigoDaVez == null) {
            codigoDaVez = UUID.randomUUID().toString();
            p.edit().putString("codigo", codigoDaVez).apply();
        }
        return codigoDaVez;
    }

    // Aviso de verificação tocado: guarda a conta; a tela pergunta (acaoPendente) e abre o jogo dela.
    private void guardarAcao(Intent i) {
        String nick = i != null ? i.getStringExtra(EXTRA_VER_JOGO) : null;
        if (nick == null || !codigo(this).equals(i.getStringExtra(EXTRA_CODIGO))) return;
        if (nick.matches("[\\w.-]{1,40}")) PokeHubPlugin.acaoVerJogo = nick;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        guardarAcao(intent);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PokeHubPlugin.class);
        super.onCreate(savedInstanceState);
        guardarAcao(getIntent());
        // A tela do app continua com prioridade alta mesmo escondida: o núcleo das contas roda nela.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }
    }
}
