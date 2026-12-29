declare module '@scratch/scratch-vm' {
  export interface VmThread {
    status: number;
  }
  export default class VirtualMachine {
    public runtime: {
      threads: VmThread[];
      currentStepTime: number;
      _step(): void;
      startHats(opcode: string, matchFields?: Record<string, string>): VmThread[] | undefined;
    };
    public extensionManager: {_registerInternalExtension(extension: unknown): string; _loadedExtensions: Map<string, string>};
    public loadProject(project: object): Promise<void>;
    public greenFlag(): void;
    public stopAll(): void;
    public quit(): void;
  }
}
