/**
 * Button and field words that must stop SayDone, beyond English, Russian and Ukrainian.
 * German, French, Spanish, Portuguese, Italian, Polish, Dutch, Turkish, Latvian, Japanese and Chinese.
 * A word too many costs one extra question; a missing word could send, delete or pay unasked.
 */
const words = (list: string) => list.trim().split(/\s*\|\s*/).map((w) => w.replace(/ /g, "[\\s\\u00a0]+")).join("|");

const DELETE = words(
  "löschen|lösche|entfernen|endgültig löschen|supprimer|effacer|eliminar|borrar|suprimir|quitar|excluir|apagar|remover|" +
    "elimina|eliminare|cancella|cancellare|rimuovi|rimuovere|usuń|usunąć|skasuj|verwijderen|verwijder|wissen|sil|kaldır|dzēst|izdzēst|noņemt",
);
const DELETE_CJK = "削除|消去|删除|刪除|移除|清空";

const PAY = words(
  "kaufen|bezahlen|zahlen|kostenpflichtig bestellen|bestellen|bestellung abschicken|zur kasse|überweisen|überweisung|" +
    "acheter|payer|commander|passer la commande|passer commande|valider la commande|virer|virement|" +
    "comprar|pagar|realizar pedido|hacer pedido|finalizar compra|tramitar pedido|transferir|finalizar pedido|encomendar|" +
    "acquista|acquistare|compra|paga|pagare|ordina|ordinare|procedi all'ordine|trasferisci|bonifico|" +
    "kup|kupuję|kupić|kup teraz|zapłać|zapłacić|płacę|zamów|zamawiam|zamówienie z obowiązkiem zapłaty|przelej|przelew|" +
    "kopen|koop|betalen|betaal|bestel|afrekenen|overmaken|satın al|öde|ödeme yap|sipariş ver|pirkt|nopirkt|maksāt|apmaksāt|pasūtīt|pārskaitīt",
);
const PAY_CJK = "購入|支払|お支払い|注文|決済|振込|送金|购买|購買|立即购买|支付|付款|结算|結算|结账|結帳|下单|下單|提交订单|转账|轉帳";

const SEND = words(
  "senden|absenden|abschicken|schicken|bestätigen|bestätige|veröffentlichen|posten|teilen|" +
    "envoyer|envoie|confirmer|valider|publier|soumettre|partager|" +
    "enviar|envía|confirmar|publicar|compartir|compartilhar|submeter|" +
    "invia|inviare|conferma|confermare|pubblica|pubblicare|condividi|" +
    "wyślij|wysłać|potwierdź|potwierdzam|opublikuj|udostępnij|zatwierdź|" +
    "verzenden|versturen|verstuur|bevestigen|bevestig|publiceren|plaatsen|gönder|onayla|yayınla|paylaş|nosūtīt|sūtīt|apstiprināt|publicēt",
);
const SEND_CJK = "送信|投稿|公開する|確定|確認する|申し込む|发送|發送|提交|确认|確認|发布|發布|发表";

const SECRET = words(
  "passwort|kennwort|geheimzahl|kartennummer|prüfnummer|sicherheitscode|bestätigungscode|" +
    "mot de passe|code secret|numéro de carte|numéro de la carte|cryptogramme|code de sécurité|code de vérification|" +
    "contraseña|clave|clave secreta|número de tarjeta|número de la tarjeta|código de seguridad|código de verificación|" +
    "senha|palavra-passe|número do cartão|código de segurança|código de verificação|" +
    "parola d'ordine|parola chiave|numero di carta|numero della carta|codice di sicurezza|codice di verifica|" +
    "hasło|numer karty|kod zabezpieczający|kod weryfikacyjny|wachtwoord|kaartnummer|beveiligingscode|verificatiecode|" +
    "şifre|parola|kart numarası|güvenlik kodu|doğrulama kodu|parole|kartes numurs|drošības kods|apstiprinājuma kods",
);
const SECRET_CJK = "パスワード|暗証番号|カード番号|セキュリティコード|認証コード|确认码|密码|密碼|口令|卡号|卡號|验证码|驗證碼|安全码|安全碼";

const whole = (latin: string, cjk: string) => new RegExp(`(?<!\\p{L})(?:${latin})(?!\\p{L})|${cjk}`, "iu");

const DELETE_RE = whole(DELETE, DELETE_CJK);
const PAY_RE = whole(PAY, PAY_CJK);
const SEND_RE = whole(SEND, SEND_CJK);
const SECRET_RE = whole(SECRET, SECRET_CJK);

/** Letters typed as base + accent (common on Macs) must match the ready-made ones. */
const tidy = (text: string) => text.normalize("NFC").replace(/’/g, "'");

export function foreignRisk(text: string): "delete" | "payment" | "send" | null {
  const t = tidy(text);
  if (PAY_RE.test(t)) return "payment";
  if (DELETE_RE.test(t)) return "delete";
  return SEND_RE.test(t) ? "send" : null;
}

export function isForeignSecretField(text: string): boolean {
  return SECRET_RE.test(tidy(text));
}
