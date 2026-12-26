package io.pokehubidle.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Tira a sessão do jogo que tenha sobrado no navegador do app. A tela "Ver o jogo" grava a sessão nele e a tira ao
 * sair; se o Android fechar o app antes disso, a marca abaixo faz a limpeza na próxima abertura.
 */
final class LimparSessao {
    static final String ORIGEM = "https://pokeidle.io";
    static final String TIRAR =
        "(function(){try{if(location.origin!=='" + ORIGEM + "')return 'fora';" +
        "localStorage.removeItem('sessao');return 'ok';}catch(e){return 'erro';}})()";
    private static final String ARQUIVO = "sessao-na-tela";
    private static final String MARCA = "aberta";
    private static final long LIMITE_MS = 15_000;

    private static Runnable emCurso; // a limpeza da abertura, enquanto a página dela carrega (linha principal)

    private LimparSessao() {}

    /** Uma tela vai usar a sessão agora: a limpeza da abertura para antes de tocar nela. Chame na linha principal. */
    static void cancelar() {
        if (emCurso != null) emCurso.run();
    }

    /** Marca que a sessão foi gravada (true) ou tirada (false) do navegador do app. */
    static void marcar(Context ctx, boolean aberta) {
        ctx.getSharedPreferences(ARQUIVO, Context.MODE_PRIVATE).edit().putBoolean(MARCA, aberta).commit();
    }

    static boolean sobrou(Context ctx) {
        return ctx.getSharedPreferences(ARQUIVO, Context.MODE_PRIVATE).getBoolean(MARCA, false);
    }

    /** Só navega em https: outro esquema (http, intent, arquivo) não abre nas telas de login e do jogo. */
    static boolean enderecoPermitido(Uri u) {
        return u != null && "https".equalsIgnoreCase(u.getScheme());
    }

    /** O mesmo, para a página principal: os quadros de dentro dela (o captcha, por exemplo) seguem as regras do site. */
    static boolean podeAbrir(WebResourceRequest req) {
        return !req.isForMainFrame() || enderecoPermitido(req.getUrl());
    }

    /** O título com o endereço do site aberto, para dar para conferir onde se está digitando. */
    static String titulo(String base, String url) {
        String host = url != null ? Uri.parse(url).getHost() : null;
        return host == null || host.isEmpty() ? base : base + " · " + host;
    }

    /** Abre uma página leve do jogo, escondida, tira a sessão e fecha. Chame na linha principal. */
    @SuppressLint("SetJavaScriptEnabled")
    static void seSobrou(final Context ctx) {
        if (!sobrou(ctx)) return;
        final WebView w = new WebView(ctx);
        final boolean[] fechada = { false };
        final Runnable fechar = () -> {
            if (fechada[0]) return;
            fechada[0] = true;
            emCurso = null;
            w.stopLoading();
            w.destroy();
        };
        emCurso = fechar;
        final Handler principal = new Handler(Looper.getMainLooper());
        w.getSettings().setJavaScriptEnabled(true);
        w.getSettings().setDomStorageEnabled(true);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return !podeAbrir(req);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (fechada[0]) return;
                v.evaluateJavascript(TIRAR, r -> {
                    if (!fechada[0] && "\"ok\"".equals(r)) marcar(ctx, false);
                    principal.post(fechar);
                });
            }
        });
        w.loadUrl(ORIGEM + "/terms");
        principal.postDelayed(fechar, LIMITE_MS);
    }
}
