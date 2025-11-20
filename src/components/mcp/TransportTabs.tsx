import {TransportType, TABS} from '../../types/mcp'

interface TransportTabsProps {
    activeTab: TransportType
    onTabChange: (tab: TransportType) => void
}

export function TransportTabs({activeTab, onTabChange}: TransportTabsProps) {
    return (
        <div className="border-b border-gray-700 bg-gray-900">
            <div className="flex">
                {TABS.map((tab) => (
                    <button
                        key={tab.id}
                        onClick={() => onTabChange(tab.id)}
                        className={`
                            flex-1 px-6 py-4 font-medium transition-all duration-200
                            ${
                                activeTab === tab.id
                                    ? 'bg-gray-800 text-white border-b-2 border-blue-500'
                                    : 'text-gray-400 hover:text-white hover:bg-gray-800/50'
                            }
                        `}>
                        <div>{tab.label}</div>
                    </button>
                ))}
            </div>
        </div>
    )
}
