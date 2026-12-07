export default function WorkspaceIcon({ workspace, large = false }) {
    const className = `workspace-icon${large ? ' workspace-icon-lg' : ''}`

    return (
        <div className={className} role="img" aria-label={`${workspace.name} workspace ikonu`}>
            {workspace.icon_image ? (
                <img src={workspace.icon_image} alt="" />
            ) : workspace.icon ? (
                <i className={`fa-solid fa-${workspace.icon}`} aria-hidden="true"></i>
            ) : (
                workspace.name[0].toLocaleUpperCase()
            )}
        </div>
    )
}
