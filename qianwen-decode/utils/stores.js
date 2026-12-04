// 云端数据访问层：三张用户私有表，均通过 RLS 按 owner_id 隔离。
// createTableAccess 返回的 list/create/update/remove 都返回 { data, error }，不 reject。
const { cloud } = require('./cloud');
const { createTableAccess } = require('./workbuddy-data-access');

const favorites = createTableAccess(cloud, {
    table: 'qw_favorites',
    columns: ['id', 'pattern_id', 'pattern_name', 'craft', 'region', 'motif', 'palette', 'created_at'],
    toRow: function (item) {
        const row = {
            pattern_id: item.patternId,
            pattern_name: item.patternName || '',
            craft: item.craft || '',
            region: item.region || '',
            motif: item.motif || '',
        };
        if (item.palette) {
            row.palette = JSON.stringify(item.palette);
        }
        return row;
    },
    fromRow: function (row) {
        let palette = [];
        try {
            palette = row.palette ? JSON.parse(row.palette) : [];
        } catch (e) {
            palette = [];
        }
        return {
            id: row.id,
            patternId: row.pattern_id,
            patternName: row.pattern_name,
            craft: row.craft,
            region: row.region,
            motif: row.motif,
            palette: palette,
            createdAt: row.created_at,
        };
    },
    orderBy: { column: 'created_at', ascending: false },
});

const palettes = createTableAccess(cloud, {
    table: 'qw_palettes',
    columns: ['id', 'name', 'pattern_id', 'pattern_name', 'colors', 'created_at'],
    toRow: function (item) {
        return {
            name: item.name,
            pattern_id: item.patternId || '',
            pattern_name: item.patternName || '',
            colors: JSON.stringify(item.colors || []),
        };
    },
    fromRow: function (row) {
        let colors = [];
        try {
            colors = row.colors ? JSON.parse(row.colors) : [];
        } catch (e) {
            colors = [];
        }
        return {
            id: row.id,
            name: row.name,
            patternId: row.pattern_id,
            patternName: row.pattern_name,
            colors: colors,
            createdAt: row.created_at,
        };
    },
    orderBy: { column: 'created_at', ascending: false },
});

const orders = createTableAccess(cloud, {
    table: 'qw_orders',
    columns: ['id', 'order_no', 'product', 'pattern_id', 'pattern_name', 'palette', 'created_at'],
    toRow: function (item) {
        const row = {
            order_no: item.orderNo,
            product: item.product,
            pattern_id: item.patternId || '',
            pattern_name: item.patternName || '',
        };
        if (item.palette) {
            row.palette = JSON.stringify(item.palette);
        }
        return row;
    },
    fromRow: function (row) {
        let palette = [];
        try {
            palette = row.palette ? JSON.parse(row.palette) : [];
        } catch (e) {
            palette = [];
        }
        return {
            id: row.id,
            orderNo: row.order_no,
            product: row.product,
            patternId: row.pattern_id,
            patternName: row.pattern_name,
            palette: palette,
            createdAt: row.created_at,
        };
    },
    orderBy: { column: 'created_at', ascending: false },
});

module.exports = { favorites, palettes, orders };
