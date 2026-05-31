import { useCallback, useEffect, useState } from 'react'
import { ApiClient } from '@/api/client'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import logoUrl from '@/image/logo.png'
import { Spinner } from '@/components/Spinner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useTranslation } from '@/lib/use-translation'
import type { ServerUrlResult } from '@/hooks/useServerUrl'

type LoginPromptProps = {
    mode?: 'login' | 'bind'
    onLogin?: (token: string) => void
    onBind?: (token: string) => Promise<void>
    baseUrl: string
    serverUrl: string | null
    setServerUrl: (input: string) => ServerUrlResult
    clearServerUrl: () => void
    requireServerUrl?: boolean
    error?: string | null
}

export function LoginPrompt(props: LoginPromptProps) {
    const { t } = useTranslation()
    const isBindMode = props.mode === 'bind'
    const [accessToken, setAccessToken] = useState('')
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [isServerDialogOpen, setIsServerDialogOpen] = useState(false)
    const [serverInput, setServerInput] = useState(props.serverUrl ?? '')
    const [serverError, setServerError] = useState<string | null>(null)

    const handleSubmit = useCallback(async (e: React.FormEvent) => {
        e.preventDefault()

        const trimmedToken = accessToken.trim()
        if (!trimmedToken) {
            setError(t('login.error.enterToken'))
            return
        }

        if (!isBindMode && props.requireServerUrl && !props.serverUrl) {
            setServerError(t('login.server.required'))
            setIsServerDialogOpen(true)
            return
        }

        setIsLoading(true)
        setError(null)

        try {
            if (isBindMode) {
                if (!props.onBind) {
                    setError(t('login.error.bindingUnavailable'))
                    return
                }
                await props.onBind(trimmedToken)
            } else {
                const client = new ApiClient('', { baseUrl: props.baseUrl })
                await client.authenticate({ accessToken: trimmedToken })
                if (!props.onLogin) {
                    setError(t('login.error.loginUnavailable'))
                    return
                }
                props.onLogin(trimmedToken)
            }
        } catch (e) {
            const fallbackMessage = isBindMode ? t('login.error.bindFailed') : t('login.error.authFailed')
            setError(e instanceof Error ? e.message : fallbackMessage)
        } finally {
            setIsLoading(false)
        }
    }, [accessToken, props, t, isBindMode])

    useEffect(() => {
        if (!isServerDialogOpen) return
        setServerInput(props.serverUrl ?? '')
    }, [isServerDialogOpen, props.serverUrl])

    const handleSaveServer = useCallback((e: React.FormEvent) => {
        e.preventDefault()
        const result = props.setServerUrl(serverInput)
        if (!result.ok) {
            setServerError(result.error)
            return
        }
        setServerError(null)
        setServerInput(result.value)
        setIsServerDialogOpen(false)
    }, [props, serverInput])

    const handleClearServer = useCallback(() => {
        props.clearServerUrl()
        setServerInput('')
        setServerError(null)
        setIsServerDialogOpen(false)
    }, [props])

    const handleServerDialogOpenChange = useCallback((open: boolean) => {
        setIsServerDialogOpen(open)
        if (!open) {
            setServerError(null)
        }
    }, [])

    const displayError = error || props.error
    const serverSummary = props.serverUrl ?? `${props.baseUrl} ${t('login.server.default')}`
    const title = isBindMode ? t('login.bind.title') : t('login.title')
    const subtitle = t('login.subtitle')
    const submitLabel = isBindMode ? t('login.bind.submit') : t('login.submit')

    const CopyIcon = (
        <div className="relative w-11 h-11 flex items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-100 to-purple-100 dark:from-indigo-900/40 dark:to-purple-900/40 shadow-sm border border-indigo-200/50 dark:border-indigo-700/50">
            <svg className="w-5 h-5 text-indigo-600 dark:text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.89 1.14l-2.8.933.933-2.8a4.5 4.5 0 011.14-1.89l12.648-12.648z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 7.125L16.862 4.487" />
            </svg>
            <svg className="absolute -top-1 -right-1 w-4 h-4 text-yellow-500 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
            </svg>
        </div>
    );

    const ListingIcon = (
        <div className="relative w-11 h-11 flex items-center justify-center rounded-2xl bg-gradient-to-br from-blue-100 to-cyan-100 dark:from-blue-900/40 dark:to-cyan-900/40 shadow-sm border border-blue-200/50 dark:border-blue-700/50">
            <svg className="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 7.125C2.25 6.504 2.754 6 3.375 6h6c.621 0 1.125.504 1.125 1.125v3.75c0 .621-.504 1.125-1.125 1.125h-6a1.125 1.125 0 01-1.125-1.125v-3.75zM14.25 8.625c0-.621.504-1.125 1.125-1.125h5.25c.621 0 1.125.504 1.125 1.125v8.25c0 .621-.504 1.125-1.125 1.125h-5.25a1.125 1.125 0 01-1.125-1.125v-8.25zM3.375 16.125c-.621 0-1.125.504-1.125 1.125v2.25c0 .621.504 1.125 1.125 1.125h6c.621 0 1.125-.504 1.125-1.125v-2.25c0-.621-.504-1.125-1.125-1.125h-6z" />
            </svg>
        </div>
    );

    const ImageIcon = (
        <div className="relative w-11 h-11 flex items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-100 to-pink-100 dark:from-fuchsia-900/40 dark:to-pink-900/40 shadow-sm border border-fuchsia-200/50 dark:border-fuchsia-700/50">
            <svg className="w-5 h-5 text-fuchsia-600 dark:text-fuchsia-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
            </svg>
            <svg className="absolute -top-1.5 -right-1.5 w-4 h-4 text-pink-500 animate-spin-slow" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2m0 14v2m9-9h-2M5 12H3m14.24-7.24l-1.42 1.42M7.18 16.82l-1.42 1.42m14.24 0l-1.42-1.42M7.18 7.18L5.76 5.76" /></svg>
        </div>
    );

    return (
        <div className="relative h-full w-full flex flex-col lg:flex-row overflow-hidden bg-white dark:bg-slate-950 font-sans">
            {/* Left Side: Workflow Presentation */}
            <div className="hidden lg:flex relative w-1/2 xl:w-[55%] flex-col justify-center items-center bg-slate-950 overflow-hidden text-white p-12 z-0 border-r border-slate-800">
                {/* Ambient background blur elements */}
                <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-blue-600/20 rounded-full blur-[120px] pointer-events-none" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-fuchsia-600/20 rounded-full blur-[120px] pointer-events-none" />
                
                {/* Content Container */}
                <div className="relative z-10 w-full max-w-lg flex flex-col gap-12 animate-in fade-in slide-in-from-left-8 duration-700">
                    <div className="space-y-5">
                        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/80 border border-slate-800 text-slate-300 text-xs font-bold tracking-widest uppercase backdrop-blur-md shadow-lg">
                            <span className="relative flex h-2.5 w-2.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-500"></span>
                            </span>
                            AI Agent Platform
                        </div>
                        <h2 className="text-4xl xl:text-5xl font-extrabold leading-[1.2] tracking-tight text-white">
                            一站式全流程 <br/> <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400">跨境生图工作流</span>
                        </h2>
                        <p className="text-slate-400 text-lg font-medium leading-relaxed max-w-md">
                            从灵感文案到爆款上架，AI Agent 自动为您打通跨境电商每个环节。
                        </p>
                    </div>

                    {/* Workflow Steps UI */}
                    <div className="relative pl-4">
                        {/* Connecting line */}
                        <div className="absolute left-[30px] top-10 bottom-10 w-[2px] bg-gradient-to-b from-blue-500 via-purple-500 to-transparent opacity-30 rounded-full"></div>

                        <div className="space-y-8">
                            {[
                                { 
                                    title: '智能解析与爆款文案', 
                                    desc: 'AI 自动分析商品卖点，生成多语言标题与五点描述。', 
                                    icon: <svg className="w-7 h-7 text-blue-200 group-hover:text-white transition-colors drop-shadow-md" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m3.75 9v6m3-3H9m1.5-12H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" /></svg>, 
                                    color: 'from-blue-500 to-indigo-500', 
                                    shadow: 'shadow-blue-500/20' 
                                },
                                { 
                                    title: '多平台适配与编排', 
                                    desc: '一键适配 Amazon、Shopify、TikTok 等主流平台格式。', 
                                    icon: <svg className="w-7 h-7 text-indigo-200 group-hover:text-white transition-colors drop-shadow-md" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418" /></svg>, 
                                    color: 'from-indigo-500 to-purple-500', 
                                    shadow: 'shadow-indigo-500/20' 
                                },
                                { 
                                    title: '全场景自动化生图', 
                                    desc: '自动生成白底主图、高端场景图及 A+ 信息图。', 
                                    icon: <svg className="w-7 h-7 text-purple-200 group-hover:text-white transition-colors drop-shadow-md" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" /></svg>, 
                                    color: 'from-purple-500 to-fuchsia-500', 
                                    shadow: 'shadow-purple-500/20' 
                                },
                                { 
                                    title: '自动上架与转化追踪', 
                                    desc: '无缝对接后台，全天候监控流量转化与数据反馈。', 
                                    icon: <svg className="w-7 h-7 text-fuchsia-200 group-hover:text-white transition-colors drop-shadow-md" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15.59 14.37a6 6 0 01-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.631 8.41m5.96 5.96a14.926 14.926 0 01-5.841 2.58m-.119-8.54a6 6 0 00-7.381 5.84h4.8m2.581-5.84a14.927 14.927 0 00-2.58 5.84m2.699 2.7c-.103.021-.207.041-.311.06a15.09 15.09 0 01-2.448-2.448 14.9 14.9 0 01.06-.312m-2.24 2.39a4.493 4.493 0 00-1.757 4.306 4.438 4.438 0 002.946-2.946 4.493 4.493 0 004.306-1.758q-2.24-2.24-4.5-4.5zM12.75 12a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" /></svg>, 
                                    color: 'from-fuchsia-500 to-pink-500', 
                                    shadow: 'shadow-fuchsia-500/20' 
                                },
                            ].map((step, idx) => (
                                <div key={idx} className="relative flex gap-6 items-start group cursor-default">
                                    <div className={`relative z-10 flex-shrink-0 w-[60px] h-[60px] rounded-2xl flex items-center justify-center shadow-xl ${step.shadow} border border-white/10 bg-slate-900 group-hover:scale-110 group-hover:-translate-y-1 transition-all duration-300 ease-out`}>
                                        <div className={`absolute inset-0 rounded-2xl bg-gradient-to-br ${step.color} opacity-20 group-hover:opacity-40 transition-opacity`}></div>
                                        <div className="relative z-10 text-2xl drop-shadow-md">{step.icon}</div>
                                    </div>
                                    <div className="flex flex-col justify-center pt-2">
                                        <h3 className="text-[17px] font-bold text-slate-100 mb-1.5 group-hover:text-white transition-colors">{step.title}</h3>
                                        <p className="text-[13px] font-medium text-slate-500 leading-relaxed group-hover:text-slate-400 transition-colors">{step.desc}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Right Side: Login Form */}
            <div className="flex-1 relative flex flex-col items-center justify-center p-6 lg:p-12 xl:p-24 z-10">
                {/* Language switcher */}
                <div className="absolute top-6 right-6 z-20">
                    <LanguageSwitcher />
                </div>

                <div className="w-full max-w-sm space-y-10 animate-in fade-in slide-in-from-right-8 duration-700">
                    {/* Header */}
                    <div className="space-y-4 flex flex-col items-center text-center">
                        <img src={logoUrl} alt="仁和信达" className="h-20 w-20 object-contain mb-2 drop-shadow-md" />
                        <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                            {title}
                        </h1>
                        <p className="text-[13px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                            {subtitle}
                        </p>
                    </div>

                    {/* Feature highlights (Mobile Only) */}
                    {!isBindMode && (
                        <div className="grid grid-cols-3 gap-2 lg:hidden">
                            {[
                                { icon: CopyIcon, title: t('login.feature.copy.title') },
                                { icon: ListingIcon, title: t('login.feature.listing.title') },
                                { icon: ImageIcon, title: t('login.feature.image.title') },
                            ].map((feature, i) => (
                                <div key={i} className="flex flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-3 text-center">
                                    <div className="mb-2 scale-75 origin-bottom">{feature.icon}</div>
                                    <div className="text-[10px] font-bold text-slate-700 dark:text-slate-300">{feature.title}</div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Form */}
                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div className="space-y-2.5">
                            <label className="text-sm font-bold text-slate-700 dark:text-slate-300 ml-1">访问令牌</label>
                            <div className="relative group">
                                <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                    <span className="text-slate-400 group-focus-within:text-blue-600 dark:group-focus-within:text-blue-400 transition-colors">
                                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                                    </span>
                                </div>
                                <input
                                    type="password"
                                    value={accessToken}
                                    onChange={(e) => setAccessToken(e.target.value)}
                                    placeholder={t('login.placeholder')}
                                    autoComplete="current-password"
                                    disabled={isLoading}
                                    className="w-full pl-12 pr-4 py-3.5 rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500 dark:focus:border-blue-500 disabled:opacity-50 transition-colors font-semibold"
                                />
                            </div>
                        </div>

                        {displayError && (
                            <div className="text-sm font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-900/50 px-4 py-2.5 rounded-xl text-center">
                                {displayError}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isLoading || !accessToken.trim()}
                            aria-busy={isLoading}
                            className="relative w-full py-3.5 rounded-xl bg-slate-900 hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500 text-white font-bold disabled:opacity-50 transition-all duration-300 shadow-md hover:shadow-xl hover:-translate-y-0.5 inline-flex items-center justify-center gap-2 overflow-hidden group"
                        >
                            {isLoading ? (
                                <>
                                    <Spinner size="sm" label={null} className="text-white" />
                                    <span>{isBindMode ? t('login.bind.submitting') : t('login.submitting')}</span>
                                </>
                            ) : (
                                <span className="flex items-center gap-2">
                                    {submitLabel}
                                    <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                                </span>
                            )}
                        </button>
                    </form>

                    {/* Help links */}
                    {!isBindMode && (
                        <div className="flex items-center justify-between text-xs font-bold text-slate-400 dark:text-slate-500 pt-6 border-t border-slate-100 dark:border-slate-800/50">
                            <a href="https://hapi.run/docs" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                                {t('login.help')}
                            </a>
                            <Dialog open={isServerDialogOpen} onOpenChange={handleServerDialogOpenChange}>
                                <DialogTrigger asChild>
                                    <button type="button" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                                        Hub {props.serverUrl ? `${t('login.server.custom')}` : `${t('login.server.default')}`}
                                    </button>
                                </DialogTrigger>
                                <DialogContent className="max-w-md">
                                    <DialogHeader>
                                        <DialogTitle>{t('login.server.title')}</DialogTitle>
                                        <DialogDescription>
                                            {t('login.server.description')}
                                        </DialogDescription>
                                    </DialogHeader>
                                    <form onSubmit={handleSaveServer} className="space-y-4">
                                        <div className="text-xs text-[var(--app-hint)]">
                                            {t('login.server.current')} {serverSummary}
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-medium">{t('login.server.origin')}</label>
                                            <input
                                                type="url"
                                                value={serverInput}
                                                onChange={(e) => {
                                                    setServerInput(e.target.value)
                                                    setServerError(null)
                                                }}
                                                placeholder={t('login.server.placeholder')}
                                                className="w-full px-3 py-2.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] text-[var(--app-fg)] placeholder:text-[var(--app-hint)] focus:outline-none focus:ring-2 focus:ring-[var(--app-button)] focus:border-transparent"
                                            />
                                            <div className="text-[11px] text-[var(--app-hint)]">
                                                {t('login.server.hint')}
                                            </div>
                                        </div>

                                        {serverError && (
                                            <div className="text-sm text-red-500">
                                                {serverError}
                                            </div>
                                        )}

                                        <div className="flex items-center justify-end gap-2">
                                            {props.serverUrl && (
                                                <Button type="button" variant="outline" onClick={handleClearServer}>
                                                    {t('login.server.useSameOrigin')}
                                                </Button>
                                            )}
                                            <Button type="submit">
                                                {t('login.server.save')}
                                            </Button>
                                        </div>
                                    </form>
                                </DialogContent>
                            </Dialog>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="absolute bottom-8 left-0 right-0 text-center text-xs font-bold text-slate-400/60 dark:text-slate-600 space-y-1.5">
                    <div>{t('login.footer')} <span className="text-red-500/80 mx-0.5">♥</span> {t('login.footer.for')}</div>
                    <div>{t('login.footer.copyright')} {new Date().getFullYear()} 仁和信达</div>
                </div>
            </div>
        </div>
    )
}

