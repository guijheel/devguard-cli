export async function loadModule(name: string): Promise<unknown> {
  return import(name);
}
