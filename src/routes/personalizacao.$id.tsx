import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { readPersonalization } from "@/lib/catalog.functions";
import { FileText } from "lucide-react";
import { MarkedPhoto } from "@/components/personalization";

const options = (id: string) =>
  queryOptions({
    queryKey: ["personalization", id],
    queryFn: () => readPersonalization({ data: { id } }),
  });

export const Route = createFileRoute("/personalizacao/$id")({
  loader: ({ params, context }) => context.queryClient.ensureQueryData(options(params.id)),
  head: () => ({
    meta: [
      { title: "Detalhes da personalização | PersonalizArte" },
      {
        name: "description",
        content:
          "Foto marcada, mensagem, áudio e imagens de referência compartilhados com a PersonalizArte.",
      },
      { property: "og:title", content: "Personalização | PersonalizArte" },
      { property: "og:description", content: "Detalhes de um pedido de personalização." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Details,
});

function Details() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(options(id));
  return (
    <main className="personalization-page store-container">
      <Link to="/" className="section-link">
        PersonalizArte
      </Link>
      {data ? (
        <>
          <h1>{data.productName}</h1>
          <h2>Personalização solicitada</h2>
          <MarkedPhoto image={data.image} name={data.productName} point={data.point} />
          {data.point && (
            <p>
              Local marcado: {data.point.x.toFixed(1)}% da esquerda · {data.point.y.toFixed(1)}% do
              topo
            </p>
          )}
          {data.instructions && <p className="shared-instructions">{data.instructions}</p>}
          {data.audio && (
            <section>
              <h2>Mensagem de áudio</h2>
              <audio controls src={data.audio} aria-label="Mensagem de áudio do cliente" />
            </section>
          )}
          {data.references.length > 0 && (
            <section>
              <h2>Arquivos anexados</h2>
              <div className="reference-grid reference-grid-large">
                {data.references.map((file, index) => (
                  <a
                    key={file.url}
                    href={file.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="reference-thumb"
                    title={file.name}
                  >
                    {file.kind === "pdf" ? (
                      <span className="reference-file">
                        <FileText />
                        <small>{file.name}</small>
                      </span>
                    ) : (
                      <img
                        src={file.url}
                        alt={`Anexo ${index + 1} enviado pelo cliente: ${file.name}`}
                      />
                    )}
                  </a>
                ))}
              </div>
            </section>
          )}
          <p className="cart-disclaimer">A arte final é confirmada pela loja antes da produção.</p>
        </>
      ) : (
        <>
          <h1>Personalização não encontrada</h1>
          <p>Confira o link compartilhado com a loja.</p>
        </>
      )}
    </main>
  );
}
