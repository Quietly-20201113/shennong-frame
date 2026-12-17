# CSV 序列化

公开入口：`import { serializeCsv, type CsvScalar } from '@shennong/utils'`。

`serializeCsv(rows: readonly (readonly CsvScalar[])[]): string` 只转换标量行，首行表头也由调用方提供。无 DOM、网络、下载、字段映射或额外依赖；UTF-8 BOM、CRLF 分行、所有单元格双引号及内部引号转义。null/undefined 为空，0/false 保留，单元格内部换行保留。

字符串去除前导空白后以 `= + @ -` 开头时加单引号作为文本，只有严格负数字符串（可含规范三位分组与小数）例外。前导控制字符独立防护，即使后接负数或普通文字也作为文本；中间的控制字符不删除。指数及任意表达式不视为负数。数值类型直接保留数值语义。

安全处理只防护初次打开；下游重新编辑/另存的行为不受此函数控制。公开类型不接受对象/日期，业务必须自行格式化。

本批唯一版本 `5.8.1-csv.20261008.1` 仅用于本地私库 VALIDATING。原版本 `5.8.0-batch-b.20261001.1` 的公开功能保留；回退消费依赖和 override，再从 registry 更新对应锁记录，不回退其他包。
