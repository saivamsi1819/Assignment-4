const {pool} = require("./db") ;

async function getTasks(){
    return await pool.query("SELECT * FROM tasks;");
}

// since async functions automatically reject when the query thro
async function getTaskId(id){
    return await pool.query(`SELECT * FROM tasks WHERE id = $1`,[id]);
}

async function insertTask(title){
    return await pool.query(`
            INSERT INTO tasks(title,done) VALUES($1,$2) RETURNING *;
        `,[title,false]);
}

async function updateTask(id,title , done){
    const task = await pool.query(`UPDATE tasks SET title=$1 , done=$2 WHERE id = $3 RETURNING *;`,[title , done ,id]);
    return task;
}

async function findTask(id){
    const task = await pool.query(`SELECT * FROM tasks WHERE id = $1`,[id]);
    return task ;
}

async function deleteTask(id){
    return await pool.query(`DELETE FROM tasks WHERE id = $1 RETURNING *`,[id]) ;
}

module.exports = {
    getTasks ,
    getTaskId ,
    insertTask,
    findTask ,
    updateTask,
    deleteTask
}