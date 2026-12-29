import api from "./api";

/** Cria (id nulo) ou edita o registro e depois envia a capa. `aoGravar` recebe o id antes do envio da capa. */
export async function salvarComCapa(
  caminho: "/admin/dicas" | "/admin/passeios",
  id: number | null,
  corpo: object,
  capa: File | null,
  aoGravar: (id: number) => void,
): Promise<void> {
  const resposta = id === null ? await api.post<{ id: number }>(caminho, corpo) : await api.patch<{ id: number }>(`${caminho}/${id}`, corpo);

  // Guardado já: se a capa falhar, salvar de novo edita em vez de criar outro.
  aoGravar(resposta.data.id);

  if (!capa) return;

  const formulario = new FormData();

  formulario.append("imagem", capa);
  await api.post(`${caminho}/${resposta.data.id}/imagem`, formulario, { headers: { "Content-Type": "multipart/form-data" } });
}
