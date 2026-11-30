// backend/src/native/cwu-mic.cs
// Captura do microfone para os comandos de voz com o Whisper. Compilado no próprio PC pelo
// compilador C# que vem com o Windows (.NET Framework), sem dependências.
//
// Grava 16 kHz, mono, 16 bits (o formato do Whisper) pela API clássica do Windows (waveIn), que
// funciona também com o app como administrador. Detecta quando a pessoa começa e para de falar pelo
// volume, com um piso de ruído que se ajusta sozinho. Cada fala vira um .wav na pasta indicada e o
// caminho sai numa linha "@@MIC@@<caminho>".
//
// Uso: cwu-mic.exe <pasta de saída> [id do microfone, -1 = padrão do Windows]
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

public static class CwuMic
{
    [StructLayout(LayoutKind.Sequential)]
    struct WAVEFORMATEX { public ushort wFormatTag; public ushort nChannels; public uint nSamplesPerSec; public uint nAvgBytesPerSec; public ushort nBlockAlign; public ushort wBitsPerSample; public ushort cbSize; }

    [StructLayout(LayoutKind.Sequential)]
    struct WAVEHDR { public IntPtr lpData; public uint dwBufferLength; public uint dwBytesRecorded; public IntPtr dwUser; public uint dwFlags; public uint dwLoops; public IntPtr lpNext; public IntPtr reserved; }

    [DllImport("winmm.dll")] static extern int waveInOpen(out IntPtr h, int dev, ref WAVEFORMATEX fmt, IntPtr cb, IntPtr inst, int flags);
    [DllImport("winmm.dll")] static extern int waveInPrepareHeader(IntPtr h, IntPtr hdr, int size);
    [DllImport("winmm.dll")] static extern int waveInAddBuffer(IntPtr h, IntPtr hdr, int size);
    [DllImport("winmm.dll")] static extern int waveInStart(IntPtr h);

    const int RATE = 16000;
    const int FRAME = 800;            // 50 ms por bloco
    const int BUFFERS = 16;
    const uint WHDR_DONE = 1;

    static void Say(string s) { Console.Out.WriteLine("@@MIC@@" + s); Console.Out.Flush(); }

    public static int Main(string[] args)
    {
        string outDir = args.Length > 0 ? args[0] : Path.GetTempPath();
        int device = args.Length > 1 ? int.Parse(args[1]) : -1;
        Directory.CreateDirectory(outDir);

        var fmt = new WAVEFORMATEX { wFormatTag = 1, nChannels = 1, nSamplesPerSec = RATE, wBitsPerSample = 16, nBlockAlign = 2, nAvgBytesPerSec = RATE * 2, cbSize = 0 };
        IntPtr h;
        int rc = waveInOpen(out h, device, ref fmt, IntPtr.Zero, IntPtr.Zero, 0);
        if (rc != 0) { Say("error open " + rc); return 2; }

        int hdrSize = Marshal.SizeOf(typeof(WAVEHDR));
        int flagsOffset = (int)Marshal.OffsetOf(typeof(WAVEHDR), "dwFlags");
        int recordedOffset = (int)Marshal.OffsetOf(typeof(WAVEHDR), "dwBytesRecorded");
        var hdrs = new IntPtr[BUFFERS];
        for (int i = 0; i < BUFFERS; i++)
        {
            var hdr = new WAVEHDR { lpData = Marshal.AllocHGlobal(FRAME * 2), dwBufferLength = FRAME * 2 };
            hdrs[i] = Marshal.AllocHGlobal(hdrSize);
            Marshal.StructureToPtr(hdr, hdrs[i], false);
            waveInPrepareHeader(h, hdrs[i], hdrSize);
            waveInAddBuffer(h, hdrs[i], hdrSize);
        }
        if (waveInStart(h) != 0) { Say("error start"); return 3; }
        Say("ready");

        // Detecção de fala
        double floor = 150;                    // piso de ruído (RMS)
        var preRoll = new Queue<short[]>();     // 400 ms antes da fala (o começo do "Ei")
        var speech = new List<short[]>();
        bool speaking = false;
        int loud = 0, quiet = 0, voiced = 0;
        int next = 0;
        var frame = new short[FRAME];

        while (true)
        {
            IntPtr hp = hdrs[next];
            if ((Marshal.ReadInt32(hp, flagsOffset) & WHDR_DONE) == 0) { Thread.Sleep(10); continue; }
            int bytes = Marshal.ReadInt32(hp, recordedOffset);
            IntPtr data = Marshal.ReadIntPtr(hp, 0);
            int n = Math.Min(bytes / 2, FRAME);
            var samples = new short[n];
            Marshal.Copy(data, samples, 0, n);
            // devolve o bloco ao Windows
            Marshal.WriteInt32(hp, flagsOffset, Marshal.ReadInt32(hp, flagsOffset) & ~(int)WHDR_DONE);
            waveInAddBuffer(h, hp, hdrSize);
            next = (next + 1) % BUFFERS;
            if (n == 0) continue;

            double sum = 0;
            for (int i = 0; i < n; i++) sum += (double)samples[i] * samples[i];
            double rms = Math.Sqrt(sum / n);
            double start = Math.Max(350, floor * 3.2);
            double stop = start * 0.6;

            if (!speaking)
            {
                floor = floor * 0.97 + Math.Min(rms, start) * 0.03;   // o piso acompanha o ambiente
                preRoll.Enqueue(samples);
                while (preRoll.Count > 8) preRoll.Dequeue();
                loud = rms > start ? loud + 1 : 0;
                if (loud >= 3)                                          // 150 ms de voz: começou
                {
                    speaking = true; quiet = 0; voiced = loud;
                    speech.Clear(); speech.AddRange(preRoll); preRoll.Clear();
                }
                continue;
            }

            speech.Add(samples);
            if (rms > stop) { quiet = 0; voiced++; } else quiet++;
            bool ended = quiet >= 14;                                   // 700 ms de silêncio: terminou
            bool tooLong = speech.Count >= 200;                         // 10 s no máximo
            if (!ended && !tooLong) continue;

            speaking = false; loud = 0;
            if (voiced >= 6)                                            // ignora estalos e ruídos curtos
            {
                try { Say(WriteWav(outDir, speech)); } catch (Exception e) { Say("error write " + e.Message); }
            }
            speech.Clear();
        }
    }

    static string WriteWav(string dir, List<short[]> blocks)
    {
        int total = 0;
        foreach (var b in blocks) total += b.Length;
        string file = Path.Combine(dir, "fala-" + DateTime.Now.Ticks + ".wav");
        using (var w = new BinaryWriter(File.Create(file)))
        {
            w.Write(new[] { 'R', 'I', 'F', 'F' }); w.Write(36 + total * 2); w.Write(new[] { 'W', 'A', 'V', 'E', 'f', 'm', 't', ' ' });
            w.Write(16); w.Write((short)1); w.Write((short)1); w.Write(RATE); w.Write(RATE * 2); w.Write((short)2); w.Write((short)16);
            w.Write(new[] { 'd', 'a', 't', 'a' }); w.Write(total * 2);
            foreach (var b in blocks) foreach (var s in b) w.Write(s);
        }
        return file;
    }
}
