export default function SiteFooter() {
  return (
    <footer className="border-t border-cyan-500/15 bg-zinc-950">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-zinc-500 sm:flex-row">
        <p>
          友情链接：
          <a
            href="https://revis.cn:8443/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-400 hover:underline"
          >
            Revis 官网
          </a>
        </p>
        <a
          href="https://beian.miit.gov.cn/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono hover:text-zinc-300"
        >
          皖ICP备2026042048号
        </a>
      </div>
    </footer>
  );
}