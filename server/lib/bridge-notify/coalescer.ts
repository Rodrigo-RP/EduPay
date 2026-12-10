/**
 * Junta avisos que llegan mientras una sincronización de la misma escuela está en curso.
 *
 * Si ya hay una corrida activa para la clave, el aviso marca "pendiente" y espera: al terminar la corrida actual se
 * ejecuta UNA más (que ya lee los cambios nuevos) y todos los avisos reciben ese resultado. Así 100 ediciones
 * seguidas en el Dashboard producen a lo sumo dos corridas por instancia, y ningún aviso se pierde: el que llega a
 * media corrida obliga a una lectura posterior. Entre instancias de Cloud Run serializa el candado de la base.
 */
export function createCoalescer<T>(run: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const active = new Map<string, { promise: Promise<T>; pending: boolean }>();
  return (key: string) => {
    const current = active.get(key);
    if (current) {
      current.pending = true;
      return current.promise;
    }
    const entry = { pending: false } as { promise: Promise<T>; pending: boolean };
    entry.promise = (async () => {
      try {
        let result: T;
        do {
          entry.pending = false;
          result = await run(key);
        } while (entry.pending);
        return result;
      } finally {
        active.delete(key);
      }
    })();
    active.set(key, entry);
    return entry.promise;
  };
}
