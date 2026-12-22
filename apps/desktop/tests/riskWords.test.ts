import { describe, expect, it } from "vitest";
import { evaluateBrowserTargetRisk } from "../src/main/os/confirmGuard";
import { isPasswordFieldDescriptor } from "../src/main/browser/cdpEngine";

const at = (label: string) => evaluateBrowserTargetRisk({ tag: "button", label });

describe("dangerous buttons in other languages", () => {
  it.each([
    ["delete", ["Löschen", "Konto löschen", "Supprimer", "Eliminar", "Borrar todo", "Excluir", "Elimina", "Usuń", "Verwijderen", "Sil", "Dzēst", "削除", "删除", "Lo\u0308schen"]],
    ["payment", ["Jetzt kaufen", "Zahlungspflichtig bestellen", "Payer", "Passer la commande", "Comprar ahora", "Pagar 20 €", "Finalizar compra", "Paga ora", "Kup teraz", "Zapłać", "Afrekenen", "Satın al", "Maksāt", "購入する", "立即购买", "支付"]],
    ["send", ["Senden", "Envoyer", "Enviar mensaje", "Invia", "Wyślij", "Versturen", "Gönder", "Nosūtīt", "送信", "发送"]],
  ])("asks before %s", (category, labels) => {
    for (const label of labels) {
      expect(at(label)?.requiresConfirm, label).toBe(true);
      expect(at(label)?.category, label).toBe(category);
    }
  });

  it("does not ask about ordinary buttons", () => {
    for (const label of ["Suchen", "Weiter", "Rechercher", "Buscar", "Cerca", "Szukaj", "Gesendet", "Silber", "Home", "Menü", "検索", "搜索", "Search", "Найти"]) {
      expect(at(label), label).toBeNull();
    }
  });

  it("keeps out of password and card fields", () => {
    for (const label of ["Passwort", "Mot de passe", "Contraseña", "Senha", "Hasło", "Kartennummer", "Numéro de carte", "Número de tarjeta", "パスワード", "密码", "验证码"]) {
      expect(isPasswordFieldDescriptor({ label }), label).toBe(true);
    }
    for (const label of ["Vorname", "Prénom", "Correo", "Città", "名前", "Email", "Имя"]) {
      expect(isPasswordFieldDescriptor({ label }), label).toBe(false);
    }
  });
});
