import { useConfiguracoes } from "../services/configuracoes";
import Icone from "./Icone";

/** "Siga o NomadPlan no Instagram": só existe quando o administrador informou o perfil. */
function LinkInstagram({ className }: { className?: string }) {
  const { instagramUrl } = useConfiguracoes();

  if (!instagramUrl) return null;

  return (
    <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className={className}>
      <Icone nome="instagram" /> Siga o NomadPlan no Instagram
    </a>
  );
}

export default LinkInstagram;
